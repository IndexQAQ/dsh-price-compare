# dsh-price-compare

A DeepSeek Harness plugin that queries **JD (京东)** and **Taobao (淘宝)** product prices through a real, logged-in Chrome session, then lists the results sorted by price.

Ships as both an **agent tool** and a **web panel**.

![The price-compare panel: a search for GPW3 on Taobao, sorted by price](docs/images/panel.png)

## Prerequisite: cdp-bridge

This plugin **requires [cdp-bridge](https://github.com/IndexQAQ/cdp-bridge)** — it does not start a browser itself, and it will not work without a browser that cdp-bridge has launched and that you have logged into.

Both storefronts render prices client-side and gate results behind login. A plain HTTP fetch returns an empty shell. cdp-bridge launches a real Chrome outside the agent sandbox and exposes it over CDP; this plugin talks to that instance.

### 1. Install cdp-bridge

```bash
git clone https://github.com/IndexQAQ/cdp-bridge.git
cd cdp-bridge
```

No dependencies. Node 22+.

### 2. Start the browser

```bash
node cli.mjs start
```

This launches a shared Chrome with a remote debugging port (`9222` by default) and a dedicated profile directory.

### 3. Log into the sites you want to query

In the Chrome window cdp-bridge opened, sign in to **JD** and/or **Taobao**. The plugin reuses this session, so leave the browser running — if you close it, price queries will fail until you start it again and log back in.

### 4. Point this plugin at that port

Set `chromePort` in the plugin configuration (see below) to the port cdp-bridge is using. `cdp-bridge` defaults to `9222`; this plugin also defaults to `9222`.

```bash
node cli.mjs status   # confirm the port and the browser version
```

## Features

- **Agent tool `price_search`** — ask for prices in conversation; supports price bounds and per-site or combined queries.
- **Web panel** — keyword input, JD/Taobao/both switch, min/max price filters, price-sorted results.
- **Zero credential storage in the default mode** — it reuses the browser you already logged into and never reads or persists cookies.
- **Optional cookie file** — for setups where you want to inject a saved session instead; supports a raw `k=v; k=v` string or a CDP-exported JSON array.

## Install this plugin

```bash
dsh plugin --profile <your-profile> add github:IndexQAQ/dsh-price-compare
```

Or from a local checkout:

```bash
dsh plugin --profile <your-profile> add ./dsh-price-compare
```

Then restart DSH so the client bundle loads.

## Configuration

Set these on the `price-compare` row in your profile's `cordis.patch.yml`:

| Key | Default | Description |
|---|---|---|
| `chromePort` | `9222` | CDP port of the browser cdp-bridge started |
| `cookieFile` | empty | Optional cookie file path |
| `maxResults` | `30` | Max results per site |
| `waitMs` | `7000` | Render wait after navigation |

```yaml
- insert:
    - id: price-compare
      name: '@local/price-compare'
      config:
        chromePort: 9222
        maxResults: 30
        waitMs: 7000
```

## Usage

In conversation:

> Check JD prices for wireless mice between 200 and 400 CNY.

Or use the **比价 / Price compare** panel in the sidebar.

Either way the work is the same: navigate to the storefront's search URL,
wait for the client to render, scroll to trigger lazy loading, then parse
titles and prices out of the rendered text and sort by price. The panel just
calls the plugin's own HTTP endpoint instead of the agent tool.

```json
{ "site": "taobao", "keyword": "GPW3", "rawItemCount": 48, "returned": 30,
  "loggedIn": true, "nick": "indexqaq",
  "items": [ { "price": 2.89, "title": "罗技GPW鼠标防滑贴二代2金刚版…" } ] }
```

## Limitations

- Only scrolls the page; it does not click "load more".
- Returns the displayed price, not coupon- or membership-adjusted final price.
- Unauthenticated queries return incomplete results.
- Parsing is based on rendered text, so a site redesign can break it.
- Each query takes roughly 8–15 seconds.
- The browser must stay running. If you stop cdp-bridge, queries fail until it is started again.
- **A storefront can rate-limit you.** JD answers a burst of queries with
  *「抱歉由于访问频繁导致无法搜索」* and no results at all — the plugin reports
  `0 件` rather than an error. Back off and retry later; there is nothing to
  fix in the code.
- **Login status is inferred, not asserted.** It looks for a nickname or known
  account markers in the rendered page. A site that renames its header can make
  the panel say *未登录* while queries still work.

## License

MIT
