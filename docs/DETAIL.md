# 比价

通过一个**已登录的浏览器会话**查询京东和淘宝的商品价格，并按价格从低到高排列。

## 它做什么

提供一个 Agent 工具和一个 Web 面板，两者共用同一套抓取逻辑：

- **工具 `price_search`** —— 在对话里直接要价格，例如「查一下京东 200-400 的无线鼠标」。
- **面板** —— 侧边栏进入后手动输入关键词，设价格区间，点查询。

结果按价格升序，包含商品标题与当前显示价。

## 前置条件

查询依赖一个**已登录对应网站的 Chrome 实例**，通过 CDP（Chrome DevTools Protocol）连接。本插件不内置登录流程，因为它拿不到你的账号凭证。

启动一个带调试端口的 Chrome，并在其中登录京东或淘宝：

```bash
# Windows
"C:\Program Files\Google\Chrome\Application\chrome.exe" \
  --remote-debugging-port=9224 \
  --user-data-dir="%LOCALAPPDATA%\Temp\pc-profile" \
  --no-first-run

# macOS
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --remote-debugging-port=9224 \
  --user-data-dir="/tmp/pc-profile" \
  --no-first-run
```

在打开的窗口里登录目标网站，然后回到面板或工具查询。

> Chrome 从 136 版起默认拒绝在普通用户目录上开调试端口，因此必须指定独立的 `--user-data-dir`。

## 认证方式

按优先级：

1. **复用已登录的 Chrome** —— 插件连接 `chromePort` 上的实例，直接用里面现成的会话。不读取、不保存任何凭证。
2. **cookie 文件** —— 若配置了 `cookieFile`，插件会注入该文件的 cookie。支持两种格式：`k=v; k=v` 原始串，或 CDP 导出的 JSON 数组。

方式 1 更安全，推荐使用。

## 配置

在 `cordis.patch.yml` 的 `price-compare` 行里修改：

| 键 | 默认值 | 说明 |
|---|---|---|
| `chromePort` | `9224` | 已登录 Chrome 的 CDP 调试端口 |
| `cookieFile` | 空 | 可选，cookie 文件路径 |
| `maxResults` | `30` | 每个站点最多返回多少条 |
| `waitMs` | `7000` | 页面加载后等待渲染的毫秒数 |

## 限制

- **不执行滚动以外的交互**。部分站点需要点击「加载更多」才能看到更多商品，本插件只滚动页面。
- **价格是页面显示的当前价**，不含店铺优惠券、会员价、跨店满减等需要登录后计算的最终到手价。
- **未登录时结果可能不全**。京东与淘宝都会对未登录用户限制部分商品展示。
- **淘宝与京东的页面结构会变**。解析基于渲染后的纯文本，若站点改版，可能需要调整解析规则。
- **单次查询数秒**。每次查询会打开一个标签页、等待渲染、滚动数屏，通常 8–15 秒。
- **仅支持 Windows 上的 CDP 直连**。其他平台需要自行确认 `chromePort` 可达。
