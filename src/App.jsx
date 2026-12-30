import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Check,
  CircleDollarSign,
  Clock3,
  History,
  Info,
  PencilLine,
  ReceiptText,
  RefreshCw,
  RotateCcw,
  Search,
  Settings2,
  Trash2,
  TrendingUp,
  WalletCards,
} from "lucide-react";
import BalanceModal from "./components/BalanceModal.jsx";
import Modal from "./components/Modal.jsx";
import OrderModal from "./components/OrderModal.jsx";
import StockRow from "./components/StockRow.jsx";
import {
  formatClock,
  formatCurrency,
  formatPercent,
  formatPrice,
  formatQuantity,
  formatSignedCurrency,
  formatTime,
  getNewYorkDate,
} from "./lib/format.js";
import { loadAccount, saveAccount } from "./lib/storage.js";
import {
  createInitialAccount,
  getAverageCost,
  getPortfolioMetrics,
  syncDayStart,
} from "./lib/trading.js";
import { MARKET_REFRESH_MS } from "./config.js";

function MarketStatus({ loading, stale, error }) {
  if (loading) {
    return (
      <span className="market-status market-status--loading">
        <i />
        Connecting to market
      </span>
    );
  }
  if (error || stale) {
    return (
      <span className="market-status market-status--stale">
        <i />
        {error ? "Market connection error" : "Showing last successful quotes"}
      </span>
    );
  }
  return (
    <span className="market-status market-status--live">
      <i />
      Market data connected
    </span>
  );
}

function PositionRow({ symbol, position, quote, storedPrice }) {
  const currentPrice = quote?.price ?? storedPrice ?? 0;
  const marketValue = currentPrice * position.shares;
  const averageCost = getAverageCost(position);
  const unrealizedPnl = marketValue - position.costBasis;
  const unrealizedPercent =
    position.costBasis > 0 ? (unrealizedPnl / position.costBasis) * 100 : 0;
  const positive = unrealizedPnl >= 0;

  return (
    <div className="position-row">
      <div className="position-symbol">
        <span className="symbol-avatar">{symbol.slice(0, 1)}</span>
        <div>
          <strong>{symbol}</strong>
          <span>{formatQuantity(position.shares)} shares</span>
        </div>
      </div>
      <div className="position-metric">
        <span>Avg. cost / Price</span>
        <strong>
          {formatCurrency(averageCost)}
          <b>/</b>
          {formatCurrency(currentPrice)}
        </strong>
      </div>
      <div className="position-metric">
        <span>Market value</span>
        <strong>{formatCurrency(marketValue)}</strong>
      </div>
      <div className={`position-pnl ${positive ? "positive" : "negative"}`}>
        <span>Unrealized P&L</span>
        <strong>
          {formatSignedCurrency(unrealizedPnl)}
          <em>
            {positive ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
            {formatPercent(unrealizedPercent)}
          </em>
        </strong>
      </div>
    </div>
  );
}

export default function App() {
  const [account, setAccount] = useState(loadAccount);
  const [quotes, setQuotes] = useState([]);
  const [marketMeta, setMarketMeta] = useState({
    loading: true,
    refreshing: false,
    fetchedAt: null,
    source: "Yahoo Finance",
    failures: [],
    error: "",
  });
  const [searchQuery, setSearchQuery] = useState("");
  const [order, setOrder] = useState(null);
  const [balanceOpen, setBalanceOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const requestIdRef = useRef(0);
  const toastTimerRef = useRef(0);

  const showToast = useCallback((message, tone = "success") => {
    setToast({ message, tone });
    window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3600);
  }, []);

  const loadMarket = useCallback(async ({ announce = false } = {}) => {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;

    setMarketMeta((current) => ({
      ...current,
      loading: announce ? true : current.loading,
      refreshing: !announce,
      error: "",
    }));

    try {
      const response = await fetch("/api/market", { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.message || "The market-data service is temporarily unavailable.");
      }
      if (requestId !== requestIdRef.current) return;

      setQuotes(payload.quotes);
      setMarketMeta({
        loading: false,
        refreshing: false,
        fetchedAt: payload.fetchedAt,
        source: payload.source,
        failures: payload.failures ?? [],
        error: "",
      });

      setAccount((current) => {
        const nextPrices = { ...current.lastPrices };
        for (const quote of payload.quotes) {
          nextPrices[quote.symbol] = quote.price;
        }
        return { ...current, lastPrices: nextPrices };
      });
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      setMarketMeta((current) => ({
        ...current,
        loading: false,
        refreshing: false,
        error: error instanceof Error ? error.message : "Unable to retrieve market data.",
      }));
      showToast(
        error instanceof Error ? error.message : "Unable to retrieve market data.",
        "error",
      );
    }
  }, [showToast]);

  useEffect(() => {
    loadMarket({ announce: true });
    const intervalId = window.setInterval(loadMarket, MARKET_REFRESH_MS);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") loadMarket();
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibility);
      requestIdRef.current += 1;
    };
  }, [loadMarket]);

  useEffect(() => {
    saveAccount(account);
  }, [account]);

  useEffect(
    () => () => {
      window.clearTimeout(toastTimerRef.current);
    },
    [],
  );

  const quotesBySymbol = useMemo(
    () => Object.fromEntries(quotes.map((quote) => [quote.symbol, quote])),
    [quotes],
  );

  const metrics = useMemo(
    () => getPortfolioMetrics(account, quotesBySymbol),
    [account, quotesBySymbol],
  );

  // When the New York trading date changes, reset the daily P&L baseline to
  // the current total assets.
  useEffect(() => {
    if (quotes.length === 0) return;
    const synced = syncDayStart(account, metrics.totalAssets, getNewYorkDate());
    if (synced !== account) setAccount(synced);
  }, [account, metrics.totalAssets, quotes.length]);

  const visibleQuotes = useMemo(() => {
    const normalized = searchQuery.trim().toLowerCase();
    if (!normalized) return quotes;
    return quotes.filter(
      (quote) =>
        quote.symbol.toLowerCase().includes(normalized) ||
        quote.name.toLowerCase().includes(normalized) ||
        (quote.sector ?? "").toLowerCase().includes(normalized),
    );
  }, [quotes, searchQuery]);

  const marketBreadth = useMemo(() => {
    if (quotes.length === 0) {
      return { advances: 0, declines: 0, score: 50, label: "Waiting for market data" };
    }
    const changes = quotes.map((quote) =>
      quote.previousClose > 0
        ? ((quote.price - quote.previousClose) / quote.previousClose) * 100
        : 0,
    );
    const advances = changes.filter((change) => change > 0).length;
    const declines = changes.filter((change) => change < 0).length;
    const averageChange =
      changes.reduce((sum, change) => sum + change, 0) / changes.length;
    const breadth = (advances - declines) / quotes.length;
    const score = Math.round(
      Math.min(100, Math.max(0, 50 + averageChange * 12 + breadth * 18)),
    );
    const label =
      score >= 68
        ? "Risk appetite rising"
        : score >= 55
          ? "Moderately bullish"
          : score >= 45
            ? "Balanced market"
            : score >= 32
              ? "Cautious tone"
              : "Risk-off sentiment";

    return { advances, declines, score, label };
  }, [quotes]);

  const positionEntries = Object.entries(account.positions).sort(
    ([firstName, first], [secondName, second]) =>
      second.shares *
        (quotesBySymbol[secondName]?.price ??
          account.lastPrices[secondName] ??
          0) -
      first.shares *
        (quotesBySymbol[firstName]?.price ??
          account.lastPrices[firstName] ??
          0),
  );

  const handleTradeSuccess = (result) => {
    setAccount(result.account);
    const transaction = result.transaction;
    setOrder(null);
    showToast(
      `${transaction.type === "buy" ? "Bought" : "Sold"} ${formatQuantity(
        transaction.quantity,
      )} shares of ${transaction.symbol}`,
    );
  };

  const handleReset = () => {
    setAccount(createInitialAccount());
    setResetOpen(false);
    setOrder(null);
    setSettingsOpen(false);
    showToast("Account reset complete. Positions and trade history were cleared.");
  };

  const handleClearHistory = () => {
    setAccount((current) => ({ ...current, transactions: [] }));
    showToast("Transaction history cleared");
  };

  const cumulativePositive = metrics.cumulativePnl >= 0;
  const todayPositive = metrics.todayPnl >= 0;
  const marketHasError = Boolean(marketMeta.error);
  const staleOnly =
    quotes.length > 0 && quotes.every((quote) => quote.stale === true);

  return (
    <div className="app-shell">
      <div className="ambient ambient--one" />
      <div className="ambient ambient--two" />

      <header className="topbar">
        <a className="brand" href="#" aria-label="PulseTrade home">
          <span className="brand-mark">
            <Activity size={21} strokeWidth={2.4} />
          </span>
          <span>
            <strong>PulseTrade</strong>
            <small>US MARKET SIMULATOR</small>
          </span>
        </a>
        <div className="topbar-meta">
          <MarketStatus
            loading={marketMeta.loading}
            stale={staleOnly}
            error={marketHasError}
          />
          <span className="topbar-divider" />
          <span className="clock-copy">
            <Clock3 size={14} />
            Updated {formatClock(marketMeta.fetchedAt)}
          </span>
        </div>
      </header>

      <main>
        <section className="overview-card glass-panel">
          <div className="overview-heading">
            <div>
              <p className="eyebrow">PAPER PORTFOLIO · USD</p>
              <h1>
                Good afternoon, <span>Investor</span>
              </h1>
              <p className="overview-subtitle">
                Test your next trading idea against the rhythm of the real market.
              </p>
            </div>
            <div className="overview-controls">
              <div className="settings-wrap">
                <button
                  className={`secondary-button ${settingsOpen ? "active" : ""}`}
                  type="button"
                  onClick={() => setSettingsOpen((open) => !open)}
                  aria-expanded={settingsOpen}
                >
                  <Settings2 size={16} />
                  Trading settings
                </button>
                {settingsOpen && (
                  <div className="settings-popover">
                    <div className="settings-title">
                      <span>
                        <strong>Trading settings</strong>
                        <small>Applies to your next order</small>
                      </span>
                      <button
                        className="icon-button icon-button--small"
                        type="button"
                        onClick={() => setSettingsOpen(false)}
                        aria-label="Close trading settings"
                      >
                        ×
                      </button>
                    </div>
                    <div className="setting-row">
                      <span>
                        <strong>0.1% simulated fee</strong>
                        <small>Charged on buys and sells</small>
                      </span>
                      <button
                        className={`toggle ${account.feeEnabled ? "on" : ""}`}
                        type="button"
                        role="switch"
                        aria-checked={account.feeEnabled}
                        onClick={() =>
                          setAccount((current) => ({
                            ...current,
                            feeEnabled: !current.feeEnabled,
                          }))
                        }
                      >
                        <i />
                        <span>{account.feeEnabled ? "On" : "Off"}</span>
                      </button>
                    </div>
                    <button
                      className="danger-link"
                      type="button"
                      onClick={() => {
                        setSettingsOpen(false);
                        setResetOpen(true);
                      }}
                    >
                      <RotateCcw size={14} />
                      Reset entire account
                    </button>
                  </div>
                )}
              </div>
              <button
                className="secondary-button secondary-button--icon"
                type="button"
                onClick={() => loadMarket()}
                disabled={marketMeta.refreshing || marketMeta.loading}
                aria-label="Refresh market data now"
              >
                <RefreshCw
                  size={16}
                  className={marketMeta.refreshing ? "spinning" : ""}
                />
                <span>Refresh quotes</span>
              </button>
            </div>
          </div>

          <div className="asset-grid">
            <div className="total-asset-block">
              <span>Total assets</span>
              <strong>{formatCurrency(metrics.totalAssets)}</strong>
              <small>
                <span className={cumulativePositive ? "positive" : "negative"}>
                  Total {formatSignedCurrency(metrics.cumulativePnl)}
                </span>
                <i>·</i>
                {metrics.totalAssets > 0
                  ? formatPercent(
                      (metrics.cumulativePnl / Math.max(account.netContributions, 1)) *
                        100,
                    )
                  : "0.00%"}
              </small>
            </div>

            <button
              className="asset-tile asset-tile--button"
              type="button"
              onClick={() => setBalanceOpen(true)}
            >
              <span className="asset-icon asset-icon--blue">
                <WalletCards size={18} />
              </span>
              <span>
                <small>Cash balance</small>
                <strong>{formatCurrency(account.cash)}</strong>
                <em>
                  <PencilLine size={12} />
                  Click to edit
                </em>
              </span>
            </button>

            <div className="asset-tile">
              <span className="asset-icon asset-icon--cyan">
                <BarChart3 size={18} />
              </span>
              <span>
                <small>Positions value</small>
                <strong>{formatCurrency(metrics.holdingsValue)}</strong>
                <em>
                  {positionEntries.length} {positionEntries.length === 1 ? "position" : "positions"}
                </em>
              </span>
            </div>

            <div className="asset-tile">
              <span
                className={`asset-icon ${
                  todayPositive ? "asset-icon--green" : "asset-icon--red"
                }`}
              >
                <TrendingUp size={18} />
              </span>
              <span>
                <small>Today's P&L</small>
                <strong className={todayPositive ? "positive" : "negative"}>
                  {formatSignedCurrency(metrics.todayPnl)}
                </strong>
                <em>
                  <span className={todayPositive ? "positive" : "negative"}>
                    {formatPercent(
                      account.dayStartEquity > 0
                        ? (metrics.todayPnl / account.dayStartEquity) * 100
                        : 0,
                    )}
                  </span>{" "}
                  Since New York day baseline
                </em>
              </span>
            </div>
          </div>
        </section>

        <div className="dashboard-grid">
          <section className="market-panel glass-panel">
            <div className="section-heading">
              <div>
                <p className="eyebrow">MARKET WATCH</p>
                <h2>Market watch</h2>
                <p>{quotes.length || 22} popular US stocks · Current-session charts</p>
              </div>
              <div className="market-panel-tools">
                <div className="mood-card">
                  <div>
                    <span>Market mood</span>
                    <strong>{marketBreadth.label}</strong>
                  </div>
                  <div className="mood-meter" aria-label={`Market mood score ${marketBreadth.score} / 100`}>
                    <i style={{ left: `${marketBreadth.score}%` }} />
                  </div>
                  <small>
                    <b className="positive">{marketBreadth.advances} up</b>
                    <span>{marketBreadth.declines} down</span>
                  </small>
                </div>
                <label className="search-box">
                  <Search size={16} />
                  <span className="sr-only">Search stocks</span>
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    placeholder="Search symbol or company"
                  />
                </label>
              </div>
            </div>

            {(marketHasError || marketMeta.failures.length > 0) && quotes.length > 0 && (
              <div className="market-banner">
                <Info size={15} />
                <span>
                  {marketHasError
                    ? "The latest market refresh failed. Showing the last successful data."
                    : `${marketMeta.failures.length} stocks have no fresh quote; all other quotes are current.`}
                </span>
                <button type="button" onClick={() => loadMarket()}>
                  Retry
                </button>
              </div>
            )}

            <div className="stock-columns" aria-hidden="true">
              <span>STOCK</span>
              <span>INTRADAY</span>
              <span>PRICE / CHANGE</span>
              <span>PAPER TRADE</span>
            </div>

            <div className="stock-list" aria-live="polite">
              {marketMeta.loading && quotes.length === 0
                ? Array.from({ length: 6 }, (_, index) => (
                    <div className="stock-skeleton" key={index}>
                      <i />
                      <span />
                      <i />
                      <i />
                    </div>
                  ))
                : visibleQuotes.map((quote) => (
                    <StockRow key={quote.symbol} stock={quote} onTrade={(symbol, mode) => setOrder({ symbol, mode })} />
                  ))}

              {!marketMeta.loading && visibleQuotes.length === 0 && (
                <div className="empty-state empty-state--compact">
                  <Search size={24} />
                  <strong>{quotes.length === 0 ? "Unable to load market data" : "No matching stocks"}</strong>
                  <span>
                    {quotes.length === 0
                      ? "Check your network connection and try again."
                      : "Try a symbol, company name, or sector keyword."}
                  </span>
                  {quotes.length === 0 && (
                    <button className="secondary-button" type="button" onClick={() => loadMarket({ announce: true })}>
                      Reconnect
                    </button>
                  )}
                </div>
              )}
            </div>
          </section>

          <aside className="side-column">
            <section className="positions-panel glass-panel">
              <div className="section-heading section-heading--compact">
                <div>
                  <p className="eyebrow">POSITIONS</p>
                  <h2>My positions</h2>
                </div>
                <span className="count-badge">
                  {positionEntries.length} {positionEntries.length === 1 ? "asset" : "assets"}
                </span>
              </div>

              <div className="positions-summary">
                <div>
                  <span>Cost basis</span>
                  <strong>
                    {formatCurrency(
                      Object.values(account.positions).reduce(
                        (sum, position) => sum + position.costBasis,
                        0,
                      ),
                    )}
                  </strong>
                </div>
                <div>
                  <span>Unrealized P&L</span>
                  {(() => {
                    const unrealized =
                      metrics.holdingsValue -
                      Object.values(account.positions).reduce(
                        (sum, position) => sum + position.costBasis,
                        0,
                      );
                    return (
                      <strong className={unrealized >= 0 ? "positive" : "negative"}>
                        {formatSignedCurrency(unrealized)}
                      </strong>
                    );
                  })()}
                </div>
              </div>

              <div className="positions-list">
                {positionEntries.length === 0 ? (
                  <div className="empty-state">
                    <span className="empty-state-icon">
                      <CircleDollarSign size={23} />
                    </span>
                    <strong>No positions yet</strong>
                    <span>Choose a stock from Market Watch to place your first paper trade.</span>
                  </div>
                ) : (
                  positionEntries.map(([symbol, position]) => (
                    <PositionRow
                      key={symbol}
                      symbol={symbol}
                      position={position}
                      quote={quotesBySymbol[symbol]}
                      storedPrice={account.lastPrices[symbol]}
                    />
                  ))
                )}
              </div>
            </section>

            <section className="history-panel glass-panel">
              <div className="section-heading section-heading--compact">
                <div>
                  <p className="eyebrow">ACTIVITY</p>
                  <h2>Transaction history</h2>
                </div>
                {account.transactions.length > 0 && (
                  <button className="text-button" type="button" onClick={handleClearHistory}>
                    <Trash2 size={14} />
                    Clear
                  </button>
                )}
              </div>

              <div className="transaction-list">
                {account.transactions.length === 0 ? (
                  <div className="empty-state empty-state--activity">
                    <ReceiptText size={23} />
                    <strong>No transactions yet</strong>
                    <span>Completed trades will show their time, shares, price, and amount here.</span>
                  </div>
                ) : (
                  account.transactions.slice(0, 40).map((transaction) => (
                    <article className="transaction-row" key={transaction.id}>
                      <span
                        className={`transaction-side ${
                          transaction.type === "buy" ? "buy" : "sell"
                        }`}
                      >
                        {transaction.type === "buy" ? (
                          <ArrowDownRight size={16} />
                        ) : (
                          <ArrowUpRight size={16} />
                        )}
                      </span>
                      <div className="transaction-main">
                        <div>
                          <strong>{transaction.symbol}</strong>
                          <span className={transaction.type === "buy" ? "buy-text" : "sell-text"}>
                            {transaction.type === "buy" ? "BUY" : "SELL"}
                          </span>
                        </div>
                        <small>
                          {formatTime(transaction.timestamp)} ·{" "}
                          {formatQuantity(transaction.quantity)} shares @ $
                          {formatPrice(transaction.price)}
                        </small>
                      </div>
                      <div className="transaction-amount">
                        <strong>
                          {transaction.type === "buy" ? "−" : "+"}
                          {formatCurrency(transaction.netAmount)}
                        </strong>
                        <small>
                          {transaction.fee > 0
                            ? `Fee ${formatCurrency(transaction.fee)}`
                            : "No fee"}
                        </small>
                      </div>
                    </article>
                  ))
                )}
              </div>
            </section>
          </aside>
        </div>
      </main>

      <footer>
        <span>
          This page is a trading simulator and never places real orders. Quotes and
          charts are provided by {marketMeta.source}, may be delayed, and are not
          investment advice.
        </span>
        <span>Paper trading · Real market context</span>
      </footer>

      {order && quotesBySymbol[order.symbol] && (
        <OrderModal
          mode={order.mode}
          quote={quotesBySymbol[order.symbol]}
          account={account}
          onClose={() => setOrder(null)}
          onSuccess={handleTradeSuccess}
        />
      )}

      {balanceOpen && (
        <BalanceModal
          account={account}
          onClose={() => setBalanceOpen(false)}
          onSave={(nextAccount) => {
            setAccount(nextAccount);
            setBalanceOpen(false);
            showToast("Cash balance updated");
          }}
        />
      )}

      {resetOpen && (
        <Modal eyebrow="DANGER ZONE" title="Reset the entire account?" onClose={() => setResetOpen(false)} width="narrow">
          <div className="reset-illustration">
            <RotateCcw size={24} />
          </div>
          <p className="reset-copy">
            This clears every position, transaction, and custom setting, and restores
            cash to the default <strong>{formatCurrency(100_000)}</strong>. This action
            cannot be undone.
          </p>
          <div className="modal-actions">
            <button className="secondary-button" type="button" onClick={() => setResetOpen(false)}>
              Cancel
            </button>
            <button className="danger-button" type="button" onClick={handleReset}>
              <RotateCcw size={15} />
              Reset account
            </button>
          </div>
        </Modal>
      )}

      <div className={`toast ${toast ? "toast--visible" : ""} ${toast?.tone === "error" ? "toast--error" : ""}`} role="status" aria-live="polite">
        {toast && (
          <>
            {toast.tone === "success" ? <Check size={17} /> : <Info size={17} />}
            <span>{toast.message}</span>
          </>
        )}
      </div>
    </div>
  );
}
