export const STOCKS = [
  { symbol: "AAPL", name: "Apple", sector: "Consumer Technology" },
  { symbol: "MSFT", name: "Microsoft", sector: "Cloud Software" },
  { symbol: "NVDA", name: "NVIDIA", sector: "Semiconductors" },
  { symbol: "TSLA", name: "Tesla", sector: "Electric Vehicles" },
  { symbol: "AMZN", name: "Amazon", sector: "E-commerce and Cloud" },
  { symbol: "GOOGL", name: "Alphabet", sector: "Internet Technology" },
  { symbol: "META", name: "Meta Platforms", sector: "Social Platforms" },
  { symbol: "AMD", name: "Advanced Micro Devices", sector: "Semiconductors" },
  { symbol: "NFLX", name: "Netflix", sector: "Streaming Entertainment" },
  { symbol: "KO", name: "Coca-Cola", sector: "Consumer Goods" },
  { symbol: "DIS", name: "Walt Disney", sector: "Media and Entertainment" },
  { symbol: "JPM", name: "JPMorgan Chase", sector: "Financial Services" },
  { symbol: "AVGO", name: "Broadcom", sector: "Semiconductors" },
  { symbol: "COST", name: "Costco", sector: "Retail" },
  { symbol: "SPCX", name: "Space Exploration Technologies", sector: "Space Technology" },
  { symbol: "PLTR", name: "Palantir Technologies", sector: "Data Analytics and Defense" },
  { symbol: "ORCL", name: "Oracle", sector: "Enterprise Software and Cloud" },
  { symbol: "COIN", name: "Coinbase Global", sector: "Digital Asset Finance" },
  { symbol: "MSTR", name: "Strategy", sector: "Bitcoin Treasury" },
  { symbol: "UBER", name: "Uber Technologies", sector: "Mobility Platforms" },
  { symbol: "INTC", name: "Intel", sector: "Semiconductors" },
  { symbol: "WMT", name: "Walmart", sector: "Retail" },
];

const QUOTE_TTL_MS = 20_000;
const quoteCache = new Map();

/**
 * Yahoo Finance's chart endpoint provides the latest price, previous close,
 * and historical time series. The local Node server and Cloudflare Worker share
 * this logic so their market-data formats cannot drift apart.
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
    throw new Error(`Yahoo Finance returned HTTP ${response.status}`);
  }

  const payload = await response.json();
  const result = payload?.chart?.result?.[0];
  const meta = result?.meta;
  const timestamps = result?.timestamp ?? [];
  const rawCloses = result?.indicators?.quote?.[0]?.close ?? [];

  if (!meta || !Number.isFinite(meta.regularMarketPrice)) {
    throw new Error("Yahoo Finance returned an incomplete market-data response");
  }

  const points = timestamps
    .map((time, index) => ({
      time,
      value: rawCloses[index],
    }))
    .filter((point) => Number.isFinite(point.value));

  // If intraday data is temporarily unavailable, use the previous close as a
  // single point so the client can still render safely.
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
      // Keep the last successful quote during an upstream outage so loaded
      // portfolios remain available for inspection.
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
