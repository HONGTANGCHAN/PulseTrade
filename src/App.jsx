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
        正在連線行情
      </span>
    );
  }
  if (error || stale) {
    return (
      <span className="market-status market-status--stale">
        <i />
        {error ? "行情連線異常" : "顯示最後成功報價"}
      </span>
    );
  }
  return (
    <span className="market-status market-status--live">
      <i />
      即時行情已連線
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
          <span>{formatQuantity(position.shares)} 股</span>
        </div>
      </div>
      <div className="position-metric">
        <span>均價 / 現價</span>
        <strong>
          {formatCurrency(averageCost)}
          <b>/</b>
          {formatCurrency(currentPrice)}
        </strong>
      </div>
      <div className="position-metric">
        <span>市值</span>
        <strong>{formatCurrency(marketValue)}</strong>
      </div>
      <div className={`position-pnl ${positive ? "positive" : "negative"}`}>
        <span>未實現損益</span>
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
        throw new Error(payload.message || "市場行情服務暫時無法使用。");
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
        error: error instanceof Error ? error.message : "無法取得市場行情。",
      }));
      showToast(
        error instanceof Error ? error.message : "無法取得市場行情。",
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

  // 紐約交易日跨日後，以當下總資產重新建立「今日損益」基準。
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
      return { advances: 0, declines: 0, score: 50, label: "等待開盤資料" };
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
        ? "風險偏好升溫"
        : score >= 55
          ? "偏多震盪"
          : score >= 45
            ? "多空拉鋸"
            : score >= 32
              ? "觀望氣氛濃"
              : "避險情緒偏高";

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
      `${transaction.type === "buy" ? "買入" : "賣出"} ${formatQuantity(
        transaction.quantity,
      )} 股 ${transaction.symbol} 已成交`,
    );
  };

  const handleReset = () => {
    setAccount(createInitialAccount());
    setResetOpen(false);
    setOrder(null);
    setSettingsOpen(false);
    showToast("帳戶已重置，持倉與交易紀錄已清空");
  };

  const handleClearHistory = () => {
    setAccount((current) => ({ ...current, transactions: [] }));
    showToast("交易紀錄已清空");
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
        <a className="brand" href="#" aria-label="PulseTrade 首頁">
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
            行情更新 {formatClock(marketMeta.fetchedAt)}
          </span>
        </div>
      </header>

      <main>
        <section className="overview-card glass-panel">
          <div className="overview-heading">
            <div>
              <p className="eyebrow">PAPER PORTFOLIO · USD</p>
              <h1>
                午安，<span>投資人</span>
              </h1>
              <p className="overview-subtitle">
                用真實市場節奏，驗證你的下一個交易想法。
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
                  交易設定
                </button>
                {settingsOpen && (
                  <div className="settings-popover">
                    <div className="settings-title">
                      <span>
                        <strong>交易設定</strong>
                        <small>套用至下一筆委託</small>
                      </span>
                      <button
                        className="icon-button icon-button--small"
                        type="button"
                        onClick={() => setSettingsOpen(false)}
                        aria-label="關閉交易設定"
                      >
                        ×
                      </button>
                    </div>
                    <div className="setting-row">
                      <span>
                        <strong>0.1% 模擬手續費</strong>
                        <small>買賣成交金額皆收取</small>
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
                        <span>{account.feeEnabled ? "開啟" : "關閉"}</span>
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
                      重置整個帳戶
                    </button>
                  </div>
                )}
              </div>
              <button
                className="secondary-button secondary-button--icon"
                type="button"
                onClick={() => loadMarket()}
                disabled={marketMeta.refreshing || marketMeta.loading}
                aria-label="立即更新行情"
              >
                <RefreshCw
                  size={16}
                  className={marketMeta.refreshing ? "spinning" : ""}
                />
                <span>更新行情</span>
              </button>
            </div>
          </div>

          <div className="asset-grid">
            <div className="total-asset-block">
              <span>總資產</span>
              <strong>{formatCurrency(metrics.totalAssets)}</strong>
              <small>
                <span className={cumulativePositive ? "positive" : "negative"}>
                  累計 {formatSignedCurrency(metrics.cumulativePnl)}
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
                <small>現金餘額</small>
                <strong>{formatCurrency(account.cash)}</strong>
                <em>
                  <PencilLine size={12} />
                  點擊編輯
                </em>
              </span>
            </button>

            <div className="asset-tile">
              <span className="asset-icon asset-icon--cyan">
                <BarChart3 size={18} />
              </span>
              <span>
                <small>持倉市值</small>
                <strong>{formatCurrency(metrics.holdingsValue)}</strong>
                <em>{positionEntries.length} 檔持倉</em>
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
                <small>今日損益</small>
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
                  自紐約開盤基準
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
                <h2>市場報價</h2>
                <p>{quotes.length || 22} 檔熱門美股 · 本交易日分時走勢</p>
              </div>
              <div className="market-panel-tools">
                <div className="mood-card">
                  <div>
                    <span>市場氛圍</span>
                    <strong>{marketBreadth.label}</strong>
                  </div>
                  <div className="mood-meter" aria-label={`市場氛圍分數 ${marketBreadth.score} / 100`}>
                    <i style={{ left: `${marketBreadth.score}%` }} />
                  </div>
                  <small>
                    <b className="positive">{marketBreadth.advances} 漲</b>
                    <span>{marketBreadth.declines} 跌</span>
                  </small>
                </div>
                <label className="search-box">
                  <Search size={16} />
                  <span className="sr-only">搜尋股票</span>
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    placeholder="搜尋代號或公司"
                  />
                </label>
              </div>
            </div>

            {(marketHasError || marketMeta.failures.length > 0) && quotes.length > 0 && (
              <div className="market-banner">
                <Info size={15} />
                <span>
                  {marketHasError
                    ? "最新行情連線失敗，目前保留上次成功資料。"
                    : `${marketMeta.failures.length} 檔股票暫無最新報價，其餘行情正常。`}
                </span>
                <button type="button" onClick={() => loadMarket()}>
                  重試
                </button>
              </div>
            )}

            <div className="stock-columns" aria-hidden="true">
              <span>股票</span>
              <span>今日走勢</span>
              <span>報價 / 漲跌</span>
              <span>模擬交易</span>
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
                  <strong>{quotes.length === 0 ? "目前無法載入行情" : "找不到符合的股票"}</strong>
                  <span>
                    {quotes.length === 0
                      ? "請確認網路連線後重新整理。"
                      : "試試股票代號、公司名稱或產業關鍵字。"}
                  </span>
                  {quotes.length === 0 && (
                    <button className="secondary-button" type="button" onClick={() => loadMarket({ announce: true })}>
                      重新連線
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
                  <h2>我的持倉</h2>
                </div>
                <span className="count-badge">{positionEntries.length} 檔</span>
              </div>

              <div className="positions-summary">
                <div>
                  <span>持倉成本</span>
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
                  <span>未實現損益</span>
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
                    <strong>尚未建立持倉</strong>
                    <span>從左側市場報價選擇股票，開始第一筆模擬交易。</span>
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
                  <h2>交易紀錄</h2>
                </div>
                {account.transactions.length > 0 && (
                  <button className="text-button" type="button" onClick={handleClearHistory}>
                    <Trash2 size={14} />
                    清空
                  </button>
                )}
              </div>

              <div className="transaction-list">
                {account.transactions.length === 0 ? (
                  <div className="empty-state empty-state--activity">
                    <ReceiptText size={23} />
                    <strong>還沒有交易紀錄</strong>
                    <span>成交後會在此顯示時間、股數、價格與金額。</span>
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
                            {transaction.type === "buy" ? "買入" : "賣出"}
                          </span>
                        </div>
                        <small>
                          {formatTime(transaction.timestamp)} ·{" "}
                          {formatQuantity(transaction.quantity)} 股 @ $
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
                            ? `含費 ${formatCurrency(transaction.fee)}`
                            : "免手續費"}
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
          本頁面為模擬交易，不涉及真實下單；報價與走勢來自 {marketMeta.source}
          ，可能延遲，非投資建議。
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
            showToast("現金餘額已更新");
          }}
        />
      )}

      {resetOpen && (
        <Modal eyebrow="DANGER ZONE" title="重置整個帳戶？" onClose={() => setResetOpen(false)} width="narrow">
          <div className="reset-illustration">
            <RotateCcw size={24} />
          </div>
          <p className="reset-copy">
            這會清除所有持倉、交易紀錄與自訂設定，並將現金恢復為預設的{" "}
            <strong>{formatCurrency(100_000)}</strong>。此操作無法復原。
          </p>
          <div className="modal-actions">
            <button className="secondary-button" type="button" onClick={() => setResetOpen(false)}>
              取消
            </button>
            <button className="danger-button" type="button" onClick={handleReset}>
              <RotateCcw size={15} />
              確認重置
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
