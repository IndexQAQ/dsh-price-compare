__ModuleLoader__.load({
  id: '@local/price-compare',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useCallback } = React;

    // ---------------------------------------------------------------------
    // 样式：只用 --dsw-alias-* 主题 token
    // ---------------------------------------------------------------------
    const css = `
.pc-wrap { padding: 24px 28px; max-width: 920px; margin: 0 auto; }
.pc-title { font-size: 18px; font-weight: 600; color: var(--dsw-alias-text-primary); margin: 0 0 4px; }
.pc-sub { font-size: 13px; color: var(--dsw-alias-text-secondary); margin: 0 0 18px; }
.pc-row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-bottom: 12px; }
.pc-input { flex: 1 1 240px; min-width: 180px; height: 34px; padding: 0 10px;
  border: 1px solid var(--dsw-alias-border-default); border-radius: 8px;
  background: var(--dsw-alias-bg-elevated); color: var(--dsw-alias-text-primary);
  font-size: 13px; outline: none; }
.pc-input:focus { border-color: var(--dsw-alias-border-focus); }
.pc-input-sm { width: 86px; flex: 0 0 auto; }
.pc-btn { height: 34px; padding: 0 16px; border-radius: 8px; border: 1px solid transparent;
  background: var(--dsw-alias-bg-brand); color: var(--dsw-alias-text-on-brand);
  font-size: 13px; font-weight: 500; cursor: pointer; }
.pc-btn:hover:not(:disabled) { opacity: .88; }
.pc-btn:disabled { opacity: .45; cursor: default; }
.pc-seg { display: inline-flex; border: 1px solid var(--dsw-alias-border-default);
  border-radius: 8px; overflow: hidden; }
.pc-seg button { height: 32px; padding: 0 14px; border: 0; background: transparent;
  color: var(--dsw-alias-text-secondary); font-size: 13px; cursor: pointer; }
.pc-seg button.on { background: var(--dsw-alias-bg-brand); color: var(--dsw-alias-text-on-brand); }
.pc-meta { font-size: 12px; color: var(--dsw-alias-text-secondary); margin: 10px 0 16px; }
.pc-list { display: flex; flex-direction: column; gap: 1px; border-radius: 10px; overflow: hidden;
  border: 1px solid var(--dsw-alias-border-default); }
.pc-item { display: flex; gap: 14px; align-items: baseline; padding: 10px 14px;
  background: var(--dsw-alias-bg-elevated); }
.pc-item:nth-child(even) { background: var(--dsw-alias-bg-sunken); }
.pc-price { flex: 0 0 86px; font-size: 15px; font-weight: 600;
  color: var(--dsw-alias-text-brand); font-variant-numeric: tabular-nums; }
.pc-name { flex: 1; font-size: 13px; color: var(--dsw-alias-text-primary); line-height: 1.45; }
.pc-err { padding: 12px 14px; border-radius: 8px; font-size: 13px;
  background: var(--dsw-alias-bg-error); color: var(--dsw-alias-text-error);
  white-space: pre-line; line-height: 1.65; }
.pc-empty { padding: 24px; text-align: center; font-size: 13px;
  color: var(--dsw-alias-text-secondary); }
.pc-hint { font-size: 12px; color: var(--dsw-alias-text-secondary); margin-top: 14px; line-height: 1.6; }
`;

    // ---------------------------------------------------------------------
    // 面板组件
    // ---------------------------------------------------------------------
    function PricePanel() {
      const [keyword, setKeyword] = useState('');
      const [site, setSite] = useState('jd');
      const [minPrice, setMinPrice] = useState('');
      const [maxPrice, setMaxPrice] = useState('');
      const [loading, setLoading] = useState(false);
      const [data, setData] = useState(null);
      const [error, setError] = useState('');

      const run = useCallback(async () => {
        const kw = keyword.trim();
        if (!kw) return;
        setLoading(true);
        setError('');
        setData(null);
        try {
          const r = await fetch('/price-compare/api/search', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              keyword: kw,
              site,
              minPrice: minPrice ? Number(minPrice) : undefined,
              maxPrice: maxPrice ? Number(maxPrice) : undefined,
            }),
          });
          const j = await r.json();
          // 部分成功也要展示：查询可能一个站点成功、另一个被风控。
          // 只要 results 里有内容就渲染结果，失败项由下方的 errors 区单独列出。
          // 以前这里按 j.ok === false 直接走整页报错，会把另一个站点的结果一并吞掉。
          const hasResults = Array.isArray(j.results) && j.results.length > 0;
          if (hasResults) {
            setData(j);
            setError('');
          } else if (!r.ok || j.ok === false) {
            setError(j.message || j.error || (j.errors && j.errors[0] && j.errors[0].message) || '查询失败');
          } else {
            setData(j);
          }
        } catch (e) {
          setError(String((e && e.message) || e));
        } finally {
          setLoading(false);
        }
      }, [keyword, site, minPrice, maxPrice]);

      const onKey = (e) => {
        if (e.key === 'Enter' && !loading) run();
      };

      const results = (data && data.results) || [];
      const errors = (data && data.errors) || [];

      return h(
        'div',
        { className: 'pc-wrap' },
        h('style', { key: 's' }, css),
        h('h2', { className: 'pc-title' }, '比价'),
        h('p', { className: 'pc-sub' }, '查询京东与淘宝的商品价格，按价格升序排列。'),
        h(
          'div',
          { className: 'pc-row' },
          h(
            'div',
            { className: 'pc-seg' },
            ['jd', 'taobao', 'both'].map((v) =>
              h(
                'button',
                {
                  key: v,
                  className: site === v ? 'on' : '',
                  onClick: () => setSite(v),
                  type: 'button',
                },
                v === 'jd' ? '京东' : v === 'taobao' ? '淘宝' : '两家'
              )
            )
          ),
          h('input', {
            className: 'pc-input',
            placeholder: '商品关键词，如 无线游戏鼠标',
            value: keyword,
            onChange: (e) => setKeyword(e.target.value),
            onKeyDown: onKey,
          }),
          h('input', {
            className: 'pc-input pc-input-sm',
            placeholder: '最低价',
            value: minPrice,
            onChange: (e) => setMinPrice(e.target.value),
            onKeyDown: onKey,
          }),
          h('input', {
            className: 'pc-input pc-input-sm',
            placeholder: '最高价',
            value: maxPrice,
            onChange: (e) => setMaxPrice(e.target.value),
            onKeyDown: onKey,
          }),
          h('button', {
            className: 'pc-btn',
            onClick: run,
            disabled: loading || !keyword.trim(),
            type: 'button',
          }, loading ? '查询中…' : '查询')
        ),

        error ? h('div', { className: 'pc-err' }, error) : null,

        results.map((r) =>
          h(
            'div',
            { key: r.site + r.keyword },
            h(
              'div',
              { className: 'pc-meta' },
              `${r.siteName}｜解析 ${r.rawItemCount} 件，显示 ${r.returned} 件` +
                (r.loggedIn ? '｜已登录' : '｜未登录，结果可能不全')
            ),
            r.items && r.items.length
              ? h(
                  'div',
                  { className: 'pc-list' },
                  r.items.map((it, i) =>
                    h(
                      'div',
                      { className: 'pc-item', key: i },
                      h('div', { className: 'pc-price' }, '¥' + it.price),
                      h('div', { className: 'pc-name' }, it.title || '(无标题)')
                    )
                  )
                )
              : h('div', { className: 'pc-empty' }, '没有匹配的商品')
          )
        ),

        errors.map((e) =>
          h('div', { key: 'e' + e.site, className: 'pc-err', style: { marginTop: 12 } },
            `${e.site}: ${e.message}`)
        ),

        !data && !error && !loading
          ? h('div', { className: 'pc-hint' },
              '提示：查询依赖已登录的 Chrome。若显示未登录或查询失败，' +
              '请先启动 cdp.mjs --visible 并在窗口内登录对应网站。')
          : null
      );
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('main', () =>
          ctx.slots.register(
            { name: 'main', key: 'price-compare' },
            PricePanel
          )
        );
      },
    };
  },
});
