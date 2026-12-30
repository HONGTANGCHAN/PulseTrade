export const STOCKS = [
  { symbol: "AAPL", name: "Apple", sector: "消費科技" },
  { symbol: "MSFT", name: "Microsoft", sector: "雲端軟體" },
  { symbol: "NVDA", name: "NVIDIA", sector: "半導體" },
  { symbol: "TSLA", name: "Tesla", sector: "電動車" },
  { symbol: "AMZN", name: "Amazon", sector: "電商與雲端" },
  { symbol: "GOOGL", name: "Alphabet", sector: "網路科技" },
  { symbol: "META", name: "Meta Platforms", sector: "社群平台" },
  { symbol: "AMD", name: "Advanced Micro Devices", sector: "半導體" },
  { symbol: "NFLX", name: "Netflix", sector: "串流娛樂" },
  { symbol: "KO", name: "Coca-Cola", sector: "消費品" },
  { symbol: "DIS", name: "Walt Disney", sector: "媒體娛樂" },
  { symbol: "JPM", name: "JPMorgan Chase", sector: "金融服務" },
  { symbol: "AVGO", name: "Broadcom", sector: "半導體" },
  { symbol: "COST", name: "Costco", sector: "零售" },
  { symbol: "SPCX", name: "Space Exploration Technologies", sector: "太空科技" },
  { symbol: "PLTR", name: "Palantir Technologies", sector: "資料分析與國防" },
  { symbol: "ORCL", name: "Oracle", sector: "企業軟體與雲端" },
  { symbol: "COIN", name: "Coinbase Global", sector: "加密貨幣金融" },
  { symbol: "MSTR", name: "Strategy", sector: "比特幣財務" },
  { symbol: "UBER", name: "Uber Technologies", sector: "行動平台" },
  { symbol: "INTC", name: "Intel", sector: "半導體" },
  { symbol: "WMT", name: "Walmart", sector: "零售" },
];

const QUOTE_TTL_MS = 20_000;
const quoteCache = new Map();

/**
 * Yahoo Finance 的 chart endpoint 提供最新價、前收盤價與歷史時間序列。
 * 本機 Node 伺服器與 Cloudflare Worker 共用這段邏輯，避免兩邊行情格式漂移。
 */
async function fetchYahooChart(symbol) {
  const url = new URL(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}`,
  );
  url.searchParams.set("interval", "5m");
  url.searchParams.set("range", "1d");
  url.searchParams.set("includePrePost", "false");
  url.searchParams.set("events", "div,split");

  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) PulseTradeSimulator/1.0",
    },
    signal: AbortSignal.timeout(8_000),
  });

  if (!response.ok) {
    throw new Error(`Yahoo Finance 回傳 HTTP ${response.status}`);
  }

  const payload = await response.json();
  const result = payload?.chart?.result?.[0];
  const meta = result?.meta;
  const timestamps = result?.timestamp ?? [];
  const rawCloses = result?.indicators?.quote?.[0]?.close ?? [];

  if (!meta || !Number.isFinite(meta.regularMarketPrice)) {
    throw new Error("Yahoo Finance 回傳的行情格式不完整");
  }

  const points = timestamps
    .map((time, index) => ({
      time,
      value: rawCloses[index],
    }))
    .filter((point) => Number.isFinite(point.value));

  // API 若暫時沒提供今日分時資料，仍用前收盤建立單點，讓前端可安全繪圖。
  if (points.length === 0) {
    const fallback =
      meta.chartPreviousClose ?? meta.previousClose ?? meta.regularMarketPrice;
    points.push({
      time: meta.regularMarketTime ?? Math.floor(Date.now() / 1000),
      value: fallback,
    });
  }

  const previousClose =
    meta.chartPreviousClose ?? meta.previousClose ?? points[0].value;

  return {
    symbol,
    price: meta.regularMarketPrice,
    previousClose,
    currency: meta.currency ?? "USD",
    exchangeName: meta.exchangeName ?? "NasdaqGS",
    marketState: meta.marketState ?? "UNKNOWN",
    regularMarketTime: meta.regularMarketTime ?? null,
    points: points.slice(-64),
  };
}

async function getQuote(symbol) {
  const cached = quoteCache.get(symbol);
  const now = Date.now();

  if (cached && now - cached.cachedAt < QUOTE_TTL_MS) {
    return { quote: cached.quote, stale: false };
  }

  try {
    const quote = await fetchYahooChart(symbol);
    quoteCache.set(symbol, { quote, cachedAt: now });
    return { quote, stale: false };
  } catch (error) {
    if (cached) {
      // 上游暫時失效時保留最後成功資料，讓已載入的頁面仍能檢視資產。
      return {
        quote: cached.quote,
        stale: true,
        warning: error instanceof Error ? error.message : String(error),
      };
    }
    throw error;
  }
}

export async function getMarketData() {
  const settled = await Promise.allSettled(
    STOCKS.map(async (stock) => {
      const result = await getQuote(stock.symbol);
      return { ...stock, ...result.quote, stale: result.stale };
    }),
  );

  const quotes = settled
    .filter((item) => item.status === "fulfilled")
    .map((item) => item.value);
  const failures = settled
    .map((item, index) =>
      item.status === "rejected"
        ? {
            symbol: STOCKS[index].symbol,
            message:
              item.reason instanceof Error
                ? item.reason.message
                : String(item.reason),
          }
        : null,
    )
    .filter(Boolean);

  return {
    quotes,
    failures,
    fetchedAt: new Date().toISOString(),
    source: "Yahoo Finance",
    delayed: true,
  };
}
