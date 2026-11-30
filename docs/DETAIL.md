# 比价

通过一个**已登录的浏览器会话**查询京东和淘宝的商品价格，并按价格从低到高排列。

## 前置条件：cdp-bridge

本插件**依赖 [cdp-bridge](https://github.com/IndexQAQ/cdp-bridge)**。它自己不启动浏览器，没有 cdp-bridge 提供并登录好的浏览器就无法工作。

京东和淘宝的价格都由客户端渲染，且对未登录用户限制展示，直接抓 HTML 只能拿到空壳。cdp-bridge 在沙箱外启动真实 Chrome 并通过 CDP 暴露出来，本插件连接那个实例。

### 1. 安装 cdp-bridge

```bash
git clone https://github.com/IndexQAQ/cdp-bridge.git
cd cdp-bridge
```

无依赖，需要 Node 22+。

### 2. 启动浏览器

```bash
node cli.mjs start
```

它会在独立 profile 上启动一个带远程调试端口的 Chrome（默认 `9222`）。

### 3. 在窗口里登录目标网站

在 cdp-bridge 打开的 Chrome 里登录**京东**和/或**淘宝**。本插件复用这个会话，所以**浏览器要保持运行**：关掉之后查询会失败，需要重新启动并登录。

### 4. 让本插件指向那个端口

把配置项 `chromePort` 设成 cdp-bridge 使用的端口。cdp-bridge 默认 `9222`，本插件默认也是 `9222`。

```bash
node cli.mjs status   # 确认端口与浏览器版本
```

## 它做什么

提供一个 Agent 工具和一个 Web 面板，两者共用同一套抓取逻辑：

- **工具 `price_search`** —— 在对话里直接要价格，例如「查一下京东 200-400 的无线鼠标」。
- **面板** —— 侧边栏进入后手动输入关键词，设价格区间，点查询。

结果按价格升序，包含商品标题与当前显示价。

## 认证方式

按优先级：

1. **复用已登录的浏览器** —— 插件连接 `chromePort` 上的实例，直接用里面现成的会话。不读取、不保存任何凭证。推荐。
2. **cookie 文件** —— 若配置了 `cookieFile`，插件会注入该文件的 cookie。支持 `k=v; k=v` 原始串，或 CDP 导出的 JSON 数组。

## 配置

在 `cordis.patch.yml` 的 `price-compare` 行里修改：

| 键 | 默认值 | 说明 |
|---|---|---|
| `chromePort` | `9222` | cdp-bridge 启动的浏览器 CDP 端口 |
| `cookieFile` | 空 | 可选，cookie 文件路径 |
| `maxResults` | `30` | 每个站点最多返回多少条 |
| `waitMs` | `7000` | 页面加载后等待渲染的毫秒数 |

```yaml
- insert:
    - id: price-compare
      name: '@local/price-compare'
      config:
        chromePort: 9222
        maxResults: 30
        waitMs: 7000
```

## 限制

- **不执行滚动以外的交互**。部分站点需要点击「加载更多」才能看到更多商品，本插件只滚动页面。
- **价格是页面显示的当前价**，不含店铺优惠券、会员价、跨店满减等最终到手价。
- **未登录时结果可能不全**。两个站点都会对未登录用户限制部分商品展示。
- **页面结构会变**。解析基于渲染后的纯文本，站点改版后可能需要调整解析规则。
- **单次查询数秒**。每次查询打开一个标签页、等待渲染、滚动数屏，通常 8–15 秒。
- **浏览器必须保持运行**。停掉 cdp-bridge 后查询会失败，直到重新启动。
