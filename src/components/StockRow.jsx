import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import AnimatedNumber from "./AnimatedNumber.jsx";
import Sparkline from "./Sparkline.jsx";
import { formatPercent, formatPrice } from "../lib/format.js";
import { SYMBOL_ACCENTS } from "../config.js";

export default function StockRow({ stock, onTrade }) {
  const change = stock.price - stock.previousClose;
  const changePercent =
    stock.previousClose > 0 ? (change / stock.previousClose) * 100 : 0;
  const positive = change >= 0;
  const TrendIcon = positive ? ArrowUpRight : ArrowDownRight;

  return (
    <article className="stock-row">
      <div className="stock-identity">
        <div
          className="ticker-mark"
          style={{ "--ticker-accent": SYMBOL_ACCENTS[stock.symbol] ?? "#57d6ff" }}
          aria-hidden="true"
        >
          {stock.symbol.slice(0, 1)}
        </div>
        <div className="stock-name">
          <div>
            <strong>{stock.symbol}</strong>
            {stock.stale && <span className="stale-dot" title="Using cached quote">Cached</span>}
          </div>
          <span>{stock.name}</span>
        </div>
      </div>

      <div className="stock-chart">
        <Sparkline
          data={stock.points}
          positive={positive}
          label={`${stock.symbol} price`}
        />
      </div>

      <div className="stock-quote">
        <AnimatedNumber
          className="stock-price"
          value={stock.price}
          format={(value) => `$${formatPrice(value)}`}
        />
        <span className={`change-pill ${positive ? "positive" : "negative"}`}>
          <TrendIcon size={14} />
          {formatPercent(changePercent)}
        </span>
      </div>

      <div className="stock-actions">
        <button className="trade-button trade-button--buy" type="button" onClick={() => onTrade(stock.symbol, "buy")}>
          Buy
        </button>
        <button className="trade-button trade-button--sell" type="button" onClick={() => onTrade(stock.symbol, "sell")}>
          Sell
        </button>
      </div>
    </article>
  );
}
