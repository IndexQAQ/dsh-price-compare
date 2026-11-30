/**
 * price-compare — 通过已登录的 Chrome 会话查询淘宝 / 京东商品价格
 *
 * 认证策略（按优先级）：
 *   1. 复用已在 chromePort 上运行的 Chrome（用户手动登录过），最安全
 *   2. 若配置了 cookieFile，则起一个临时无头 Chrome 并注入该 cookie 文件
 */

import fs from 'node:fs';
import { spawn } from 'node:child_process';

// ---------------------------------------------------------------------------
// 工具函数
// ---------------------------------------------------------------------------

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

const SITE = {
  jd: {
    name: '京东',
    searchUrl: (q) => `https://search.jd.com/Search?keyword=${encodeURIComponent(q)}&enc=utf-8`,
    hosts: ['jd.com'],
  },
  taobao: {
    name: '淘宝',
    searchUrl: (q) => `https://s.taobao.com/search?q=${encodeURIComponent(q)}`,
    hosts: ['taobao.com'],
  },
};

// ---------------------------------------------------------------------------
// CDP 客户端（只用到极少几个方法）
// ---------------------------------------------------------------------------

async function probePort(port, timeoutMs = 2000) {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/json/version`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

class Tab {
  constructor(ws, tabId, port) {
    this.ws = ws;
    this.tabId = tabId;
    this.port = port;
    this.id = 0;
    this.pending = new Map();
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && this.pending.has(m.id)) {
        this.pending.get(m.id)(m);
        this.pending.delete(m.id);
      }
    };
  }

  send(method, params = {}) {
    return new Promise((resolve) => {
      const i = ++this.id;
      this.pending.set(i, resolve);
      this.ws.send(JSON.stringify({ id: i, method, params }));
    });
  }

  async evaluate(expression) {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true });
    return r?.result?.result?.value;
  }

  async close() {
    try {
      this.ws.close();
    } catch {}
    try {
      await fetch(`http://127.0.0.1:${this.port}/json/close/${this.tabId}`);
    } catch {}
  }
}

async function openTab(port, url) {
  const r = await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, {
    method: 'PUT',
  });
  if (!r.ok) throw new Error(`无法在该端口新建标签页 (${r.status})`);
  const tab = await r.json();
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = () => rej(new Error('CDP WebSocket 连接失败'));
  });
  const t = new Tab(ws, tab.id, port);
  await t.send('Page.enable');
  await t.send('Runtime.enable');
  return t;
}

// ---------------------------------------------------------------------------
// cookie 注入（用于 cookieFile 模式）
// ---------------------------------------------------------------------------

function parseCookieFile(raw, hostname) {
  const domain = hostname.replace(/^www\./, '').split('.').slice(-2).join('.');
  const text = raw.trim();

  if (text.startsWith('[')) {
    return JSON.parse(text).map((c) => ({
      name: c.name,
      value: c.value,
      domain: c.domain || domain,
      path: c.path || '/',
      secure: c.secure !== false,
      httpOnly: !!c.httpOnly,
    }));
  }

  const out = [];
  for (const part of text.split(';')) {
    const s = part.trim();
    if (!s) continue;
    const eq = s.indexOf('=');
    if (eq < 1) continue;
    out.push({
      name: s.slice(0, eq).trim(),
      value: s.slice(eq + 1),
      domain: '.' + domain,
      path: '/',
      secure: true,
      httpOnly: false,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// 抓取
// ---------------------------------------------------------------------------

async function grab(port, url, waitMs, cookieFile) {
  const tab = await openTab(port, 'about:blank');
  try {
    if (cookieFile && fs.existsSync(cookieFile)) {
      const raw = fs.readFileSync(cookieFile, 'utf8');
      const host = new URL(url).hostname;
      const jar = parseCookieFile(raw, host);
      await tab.send('Network.enable');
      for (const c of jar) {
        await tab.send('Network.setCookie', {
          name: c.name,
          value: c.value,
          domain: c.domain,
          path: c.path,
          secure: c.secure,
          httpOnly: c.httpOnly,
          url: `https://${c.domain.replace(/^\./, '')}/`,
        });
      }
    }

    await tab.send('Page.navigate', { url });
    await sleep(waitMs);

    // 触发懒加载
    for (let i = 0; i < 3; i++) {
      await tab.evaluate('window.scrollTo(0, document.body.scrollHeight)');
      await sleep(1200);
    }

    const title = await tab.evaluate('document.title');
    const text = (await tab.evaluate('document.body ? document.body.innerText : ""')) || '';
    const loginLinks = await tab.evaluate(
      'document.querySelectorAll("a[href*=\\"passport.jd.com\\"], a[href*=\\"login.taobao.com\\"]").length'
    );
    const nick = await tab.evaluate(
      '(document.querySelector(".nickname")||{}).innerText || (document.querySelector(".site-nav-user")||{}).innerText || ""'
    );
    // 登录痕迹：页面里出现这些字样，说明会话是有效的。
    // 单看 loginLinks 不够——未登录和已登录页面都会残留 login.taobao.com 链接。
    const loggedInMarkers = await tab.evaluate(
      '["我的淘宝","已买到的宝贝","我的订单","退出登录"].filter(t => document.body && document.body.innerText.includes(t)).length'
    );

    return { title, text, loginLinks, nick, loggedInMarkers };
  } finally {
    await tab.close();
  }
}

// ---------------------------------------------------------------------------
// 解析：从 innerText 里提取 标题 + 价格
// ---------------------------------------------------------------------------

const NOISE =
  /广告|国家补贴|最高减|京东物流|自营|旗舰店|企业版|购物车|我的订单|免费注册|切换|配送至|仅显示有货|货到付款|全球购|^品牌$|^新品$|^店铺$|全部商品|筛选|综合|销量|评论|排序|下一页|上一页|共\d+页|榜·第|已售|加购|正品行货|新人专享|券满|秒杀|人付款|人评价|人逛过|优惠后|官方立减|分期|包邮|发货地|退货|公益|百亿|天猫|淘宝首页|收藏夹|我的淘宝|亲，|登录/;

function parseItems(text, maxResults) {
  const lines = text
    .split('\n')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  const items = [];

  for (let i = 0; i < lines.length; i++) {
    const L = lines[i];
    let price = NaN;
    let consumed = 1;

    // A) ¥123 或 ¥123.45 单行
    const inline = L.match(/^[¥￥]\s*(\d+(?:\.\d+)?)$/);
    if (inline) {
      price = parseFloat(inline[1]);
    }
    // B) ¥ 独占一行，后面跟整数 / 小数点 / 小数
    else if (L === '¥' || L === '￥') {
      let ps = '';
      let j = i + 1;
      if (j < lines.length && /^\d+$/.test(lines[j])) {
        ps = lines[j];
        j++;
        consumed = j - i;
        if (j < lines.length && /^\.$/.test(lines[j])) {
          j++;
          if (j < lines.length && /^\d+$/.test(lines[j])) {
            ps += '.' + lines[j];
            j++;
          }
          consumed = j - i;
        } else if (j < lines.length && /^\.\d+$/.test(lines[j])) {
          ps += lines[j];
          j++;
          consumed = j - i;
        }
      }
      if (ps) price = parseFloat(ps);
    }

    if (!Number.isFinite(price) || price <= 0) continue;

    // 往上找标题
    let title = '';
    for (let k = i - 1; k >= Math.max(0, i - 40); k--) {
      const T = lines[k];
      if (!T || T === '¥' || T === '￥') continue;
      if (NOISE.test(T)) continue;
      if (T.startsWith('“') || T.startsWith('"') || T.startsWith('「')) continue;
      if (/^\d/.test(T)) continue;
      if (/^[¥￥\d\.\s\-–—]+$/.test(T)) continue;
      if (/^[A-Za-z0-9\s\.\-\+/]+$/.test(T)) continue;
      if (T.length < 10) continue;
      title = T;
      break;
    }

    items.push({ title, price });
    i += consumed - 1;
  }

  // 去重
  const seen = new Set();
  const uniq = [];
  for (const it of items) {
    const key = it.title.replace(/[（）()\s\/\-]/g, '').slice(0, 20) + '|' + it.price;
    if (seen.has(key)) continue;
    seen.add(key);
    uniq.push(it);
  }

  uniq.sort((a, b) => a.price - b.price);
  return {
    total: uniq.length,
    items: uniq.slice(0, maxResults),
  };
}

// ---------------------------------------------------------------------------
// 主入口
// ---------------------------------------------------------------------------

async function queryPrice({ site, keyword, minPrice, maxPrice, config }) {
  const s = SITE[site];
  if (!s) throw new Error(`不支持的站点: ${site}（可用: jd, taobao）`);

  const port = config?.chromePort ?? 9222;
  const waitMs = config?.waitMs ?? 7000;
  const maxResults = config?.maxResults ?? 30;
  const cookieFile = config?.cookieFile || '';

  const version = await probePort(port);
  if (!version) {
    throw new Error(
      `端口 ${port} 上没有可用的 Chrome。\n` +
        `请先启动并登录：\n` +
        `  node D:\\DSH\\_tools\\cdp.mjs stop\n` +
        `  node D:\\DSH\\_tools\\cdp.mjs start --visible\n` +
        `然后在打开的窗口里登录${s.name}，再重试。`
    );
  }

  const url = s.searchUrl(keyword);
  const raw = await grab(port, url, waitMs, cookieFile);
  const parsed = parseItems(raw.text, maxResults);

  let items = parsed.items;
  if (Number.isFinite(minPrice)) items = items.filter((x) => x.price >= minPrice);
  if (Number.isFinite(maxPrice)) items = items.filter((x) => x.price <= maxPrice);

  return {
    site,
    siteName: s.name,
    keyword,
    url,
    pageTitle: raw.title || '',
    loggedIn: Boolean(raw.nick && raw.nick.trim()) || raw.loggedInMarkers > 0,
    nick: (raw.nick || '').trim(),
    rawItemCount: parsed.total,
    returned: items.length,
    items,
    textLength: raw.text.length,
  };
}

// ---------------------------------------------------------------------------
// 插件导出
// ---------------------------------------------------------------------------

export const inject = ['tools', 'webServer'];

export function apply(ctx, config) {
  ctx.effect(() => {
    const disposers = [];

    // ---------------------- Web API：供面板调用 ----------------------
    const web = ctx.get('webServer');
    if (web) {
      disposers.push(
        web.register({
          kind: 'exact',
          path: '/price-compare/api/search',
          handler: async (req, res) => {
            const send = (code, obj) => {
              const body = JSON.stringify(obj);
              res.statusCode = code;
              res.setHeader('content-type', 'application/json; charset=utf-8');
              res.setHeader('content-length', Buffer.byteLength(body));
              res.end(body);
            };

            if (req.method !== 'POST') {
              send(405, { ok: false, message: 'method not allowed' });
              return;
            }

            try {
              // 读取请求体
              const chunks = [];
              for await (const c of req) chunks.push(c);
              const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');

              const keyword = String(body.keyword || '').trim();
              if (!keyword) {
                send(400, { ok: false, message: '缺少 keyword' });
                return;
              }

              const sites =
                body.site === 'both'
                  ? ['jd', 'taobao']
                  : [body.site === 'taobao' ? 'taobao' : 'jd'];

              const results = [];
              const errors = [];
              for (const site of sites) {
                try {
                  const r = await queryPrice({
                    site,
                    keyword,
                    minPrice: body.minPrice,
                    maxPrice: body.maxPrice,
                    config,
                  });
                  results.push(r);
                } catch (e) {
                  errors.push({ site, message: String((e && e.message) || e) });
                }
              }
              send(200, { ok: errors.length === 0, results, errors });
            } catch (e) {
              send(500, { ok: false, message: String((e && e.message) || e) });
            }
          },
        })
      );
    }

    disposers.push(
      ctx.tools.register(
        {
          name: 'price_search',
          description:
            'Search product prices on JD (京东) or Taobao (淘宝) using the logged-in browser session. ' +
            'Returns a price-sorted list of products. Requires a Chrome instance already logged in on the configured debug port.',
          parameters: {
            type: 'object',
            properties: {
              keyword: {
                type: 'string',
                description: 'Product search keyword, for example 无线游戏鼠标 or GPW3.',
              },
              site: {
                type: 'string',
                enum: ['jd', 'taobao', 'both'],
                description: 'Which storefront to query. Defaults to jd.',
              },
              minPrice: {
                type: 'number',
                description: 'Optional lower price bound in CNY, inclusive.',
              },
              maxPrice: {
                type: 'number',
                description: 'Optional upper price bound in CNY, inclusive.',
              },
              limit: {
                type: 'number',
                description: 'Maximum number of results per site. Defaults to 30.',
              },
            },
            required: ['keyword'],
          },
          output: {
            schema: {
              type: 'object',
              properties: {
                ok: { type: 'boolean' },
                results: { type: 'array' },
                errors: { type: 'array' },
              },
            },
            render(_args, value) {
              const blocks = [];
              if (!value || typeof value !== 'object') {
                return [{ type: 'text', text: '无结果' }];
              }
              const sections = [];
              for (const r of value.results || []) {
                const lines = [
                  `## ${r.siteName} — ${r.keyword}`,
                  `登录状态: ${r.loggedIn ? '已登录 ' + (r.nick || '') : '未登录（部分内容可能受限）'}`,
                  `共解析 ${r.rawItemCount} 件，返回 ${r.returned} 件`,
                  '',
                ];
                for (const it of r.items) {
                  lines.push(`- ¥${it.price}  ${it.title || '(无标题)'}`);
                }
                sections.push(lines.join('\n'));
              }
              for (const e of value.errors || []) {
                sections.push(`## 失败：${e.site}\n${e.message}`);
              }
              blocks.push({ type: 'text', text: sections.join('\n\n') });
              return blocks;
            },
          },
          async execute(args) {
            const cfg = { ...config, ...(args.config || {}) };
            const sites =
              args.site === 'both' ? ['jd', 'taobao'] : [args.site === 'taobao' ? 'taobao' : 'jd'];

            const results = [];
            const errors = [];

            for (const site of sites) {
              try {
                const r = await queryPrice({
                  site,
                  keyword: args.keyword,
                  minPrice: args.minPrice,
                  maxPrice: args.maxPrice,
                  config: { ...cfg, maxResults: args.limit ?? cfg.maxResults },
                });
                results.push(r);
              } catch (e) {
                errors.push({ site, message: String(e && e.message ? e.message : e) });
              }
            }

            return { ok: errors.length === 0, results, errors };
          },
        },
        {}
      )
    );

    return () => {
      for (const d of disposers) {
        try {
          d();
        } catch {}
      }
    };
  });
}
