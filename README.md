# PulseTrade 美股模擬交易

一個可立即啟動的美股模擬交易儀表板。行情與分時走勢由伺服器代理即時向 Yahoo Finance Chart API 取得；委託、持倉、現金與損益全部在瀏覽器內模擬，不會送出真實交易。

公開網站：<https://pulsetrade-us.chanht.workers.dev>

## 功能

- 自訂現金餘額，支援正數驗證與完整帳戶重置
- 22 檔熱門美股（包含 SPCX、PLTR、ORCL、COIN、MSTR、UBER、INTC、WMT）的真實最新報價、前收盤價與本交易日分時走勢
- 以市場上漲／下跌家數與平均漲跌幅計算市場氛圍
- 市價買賣、小數股、餘額試算與可開關的 0.1% 手續費
- 現金不足、持股不足、空白與非法股數的明確錯誤提示
- 已實現與未實現損益、今日損益、累計損益及平均成本
- 最新交易排在最前的交易紀錄，可單獨清空
- localStorage 自動持久化；載入時會驗證並修復損壞資料
- 桌面雙欄與手機單欄響應式版面

## 環境需求

- Node.js 20 以上
- npm 10 以上
- 可連線至 `query1.finance.yahoo.com`

## 安裝與啟動

```bash
npm install
npm run dev
```

開啟 <http://localhost:5173>。開發模式由同一個 Node 服務同時提供 Vite 中繼與 `/api/market` 行情代理。

正式模式：

```bash
npm run build
npm start
```

可用環境變數 `PORT` 更改連接埠，例如 PowerShell：

```powershell
$env:PORT = "8080"
npm start
```

## 雲端部署

公開版本部署在 Cloudflare Workers，與 GitHub 內的原始碼使用相同建置流程：

```text
使用者瀏覽器
  ├─ 靜態 HTML / CSS / JavaScript：Workers Assets
  └─ GET /api/market：Cloudflare Worker
                         └─ Yahoo Finance Chart API
```

Cloudflare Worker 負責執行 `/api/market`，因此正式網站不需要瀏覽器 CORS proxy，也不依賴個人電腦開機。GitHub Pages 只能託管靜態檔案，無法執行這個伺服器端行情代理。

重新部署：

```bash
npx wrangler login
npm run deploy
```

Worker 設定位於 `wrangler.jsonc`；本機 Node 與 Worker 共用 `shared/market.mjs`，確保行情來源、股票清單、快取與錯誤格式一致。

## 驗證

```bash
npm test
npm run build
```

瀏覽器冒煙測試需要先啟動正式伺服器。它使用本機 Chrome 執行完整交易流程並產生桌面、手機截圖：

```bash
npm start
# 另一個終端
npm run smoke
```

若 Chrome 不在預設 Windows 路徑，可設定 `CHROME_PATH`；已有其他服務時可用 `BASE_URL` 指向它。

## 行情與模擬規則

- 行情：`GET /api/market` 在伺服器端呼叫 Yahoo Finance `v8/finance/chart`，取得最新價、前收盤價與 5 分鐘分時資料。
- 快取：每檔行情快取 20 秒，瀏覽器每 30 秒更新；上游失敗時可顯示最後成功資料並標示狀態。
- 成交：以當下畫面取得的最新價即時撮合。買入股款與手續費一併計入成本；賣出手續費自入帳金額扣除。
- 損益：累計損益為總資產減去淨投入；自訂現金視為存入或提出，不會製造虛假投資損益。
- 持久化：`cash`、`positions`、`transactions`、`feeEnabled`、損益基準與最後價格都存在瀏覽器的 `pulsetrade.account.v1`。
- Yahoo Finance 資料可能延遲、受市場開休市影響，或暫時限制存取；此頁面僅供模擬與產品展示，不是投資建議。

## 目錄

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
