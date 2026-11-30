# dsh-price-compare

A DeepSeek Harness plugin that queries **JD (京东)** and **Taobao (淘宝)** product prices through a real, logged-in Chrome session, then lists the results sorted by price.

Ships as both an **agent tool** and a **web panel**.

## Why a browser session

Both sites render prices client-side and gate results behind login. Fetching the HTML directly returns an empty shell, and plain HTTP requests are rejected. This plugin drives a Chrome instance over CDP, so what it reads is exactly what a logged-in user would see.

## Features

- **Agent tool `price_search`** — ask for prices in conversation; supports price bounds and per-site or combined queries.
- **Web panel** — keyword input, JD/Taobao/both switch, min/max price filters, price-sorted results.
- **Zero credential storage in the default mode** — it reuses a Chrome you already logged into and never reads or persists cookies.
- **Optional cookie file** — for headless setups; supports a raw `k=v; k=v` string or a CDP-exported JSON array.

## Install

```bash
dsh plugin --profile <your-profile> add github:<owner>/dsh-price-compare
```

Or from a local checkout:

```bash
dsh plugin --profile <your-profile> add ./dsh-price-compare
```

Then restart DSH so the client bundle loads.

## Prepare a logged-in browser

```bash
# Windows
"C:\Program Files\Google\Chrome\Application\chrome.exe" \
  --remote-debugging-port=9224 \
  --user-data-dir="%LOCALAPPDATA%\Temp\pc-profile" \
  --no-first-run
```

```bash
# macOS
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --remote-debugging-port=9224 \
  --user-data-dir="/tmp/pc-profile" \
  --no-first-run
```

Log into JD and/or Taobao in that window, leave it running, then query.

> Chrome 136+ refuses to expose a debugging port on the default user-data-dir, so a separate directory is required.

## Configuration

Set these on the `price-compare` row in your profile's `cordis.patch.yml`:

| Key | Default | Description |
|---|---|---|
| `chromePort` | `9224` | CDP port of the logged-in Chrome |
| `cookieFile` | empty | Optional cookie file path |
| `maxResults` | `30` | Max results per site |
| `waitMs` | `7000` | Render wait after navigation |

## Usage

In conversation:

> Check JD prices for wireless mice between 200 and 400 CNY.

Or use the **价格对比 / Price compare** panel in the sidebar.

## Limitations

- Only scrolls the page; it does not click "load more".
- Returns the displayed price, not coupon- or membership-adjusted final price.
- Unauthenticated queries return incomplete results.
- Parsing is based on rendered text, so a site redesign can break it.
- Each query takes roughly 8–15 seconds.

## License

MIT
