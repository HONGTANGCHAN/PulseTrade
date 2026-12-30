# PulseTrade — US Stock Market Simulator

A ready-to-run US stock trading simulator and portfolio dashboard. Live quotes and intraday charts are retrieved from the Yahoo Finance Chart API through a server-side proxy. Orders, positions, cash balances, and profit and loss are simulated entirely in the browser; no real orders are ever submitted.

Live website: <https://pulsetrade-us.chanht.workers.dev>

## Features

- Editable cash balance with positive-number validation and a full account reset
- Real-time quotes, previous closes, and current-session intraday charts for 22 popular US stocks, including SPCX, PLTR, ORCL, COIN, MSTR, UBER, INTC, and WMT
- Market sentiment derived from advancing and declining stocks and their average price change
- Market orders with fractional shares, order estimates, and optional 0.1% trading fees
- Clear validation messages for insufficient cash, insufficient shares, empty quantities, and invalid quantities
- Realized and unrealized P&L, daily P&L, cumulative P&L, and average cost basis
- Transaction history with the newest trades first and an option to clear records
- Automatic localStorage persistence with validation and recovery for corrupted data
- Responsive two-column desktop layout and single-column mobile layout

## Requirements

- Node.js 20 or later
- npm 10 or later
- Network access to `query1.finance.yahoo.com`

## Install and Run Locally

```bash
npm install
npm run dev
```

Open <http://localhost:5173>. In development mode, a single Node process serves the Vite middleware and the `/api/market` market-data proxy.

Production mode:

```bash
npm run build
npm start
```

Set the `PORT` environment variable to change the port. For example, in PowerShell:

```powershell
$env:PORT = "8080"
npm start
```

## Cloud Deployment

The public application is deployed on Cloudflare Workers and uses the same build as the source code in this GitHub repository:

```text
User browser
  ├─ Static HTML / CSS / JavaScript: Workers Assets
  └─ GET /api/market: Cloudflare Worker
                         └─ Yahoo Finance Chart API
```

The Cloudflare Worker handles `/api/market`. The production application therefore does not rely on a browser-side CORS proxy or a continuously running personal computer. GitHub Pages can host static files only, so it cannot provide this server-side market-data proxy.

To redeploy:

```bash
npx wrangler login
npm run deploy
```

Worker configuration is stored in `wrangler.jsonc`. The local Node server and Cloudflare Worker share `shared/market.mjs`, keeping the stock list, market-data format, cache policy, and error handling consistent.

## Verification

```bash
npm test
npm run build
```

The browser smoke test requires the production server to be running. It uses local Chrome to exercise the complete trading workflow and generate desktop and mobile screenshots:

```bash
npm start
# In another terminal
npm run smoke
```

If Chrome is not installed in the default Windows location, set `CHROME_PATH`. To test another running deployment, set `BASE_URL` to its URL.

## Market Data and Simulation Rules

- **Market data:** `GET /api/market` calls Yahoo Finance's server-side `v8/finance/chart` endpoint to retrieve the latest price, previous close, and 5-minute intraday data.
- **Caching:** Each quote is cached for 20 seconds, and the browser refreshes every 30 seconds. If the upstream service fails, the app can display the last successful data and clearly mark it as stale.
- **Execution:** Orders are filled immediately at the latest available quote. For purchases, the trade value and fee are included in the cost basis. For sales, the fee is deducted from the proceeds.
- **Profit and loss:** Cumulative P&L is total assets minus net contributions. Manual cash adjustments are treated as deposits or withdrawals so they do not create artificial investment gains or losses.
- **Persistence:** `cash`, `positions`, `transactions`, `feeEnabled`, P&L baselines, and the latest prices are stored in the browser under `pulsetrade.account.v1`.
- **Data limitations:** Yahoo Finance data may be delayed, affected by market hours, or temporarily unavailable. This application is intended for simulation and demonstration only and is not investment advice.

## Project Structure

```text
Stock Market Simulator/
├── .github/
│   └── workflows/
│       └── ci.yml
├── src/
│   ├── components/
│   │   ├── AnimatedNumber.jsx
│   │   ├── BalanceModal.jsx
│   │   ├── Modal.jsx
│   │   ├── OrderModal.jsx
│   │   ├── Sparkline.jsx
│   │   └── StockRow.jsx
│   ├── lib/
│   │   ├── format.js
│   │   ├── storage.js
│   │   └── trading.js
│   ├── App.jsx
│   ├── config.js
│   ├── main.jsx
│   └── styles.css
├── scripts/
│   └── smoke.mjs
├── public/
│   └── _headers
├── shared/
│   └── market.mjs
├── tests/
│   └── trading.test.js
├── .gitignore
├── index.html
├── package-lock.json
├── package.json
├── README.md
├── server.mjs
├── vite.config.js
├── worker.mjs
└── wrangler.jsonc
```
