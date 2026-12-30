import { useMemo, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Info, ShieldCheck } from "lucide-react";
import Modal from "./Modal.jsx";
import {
  calculateFee,
  executeTrade,
  getAverageCost,
} from "../lib/trading.js";
import {
  formatCurrency,
  formatPercent,
  formatQuantity,
} from "../lib/format.js";
import { FEE_RATE, MAX_DECIMALS } from "../config.js";

export default function OrderModal({
  mode,
  quote,
  account,
  onClose,
  onSuccess,
}) {
  const [type, setType] = useState(mode);
  const [quantityInput, setQuantityInput] = useState("");
  const [error, setError] = useState("");
  const quantity = Number(quantityInput);
  const validQuantity = Number.isFinite(quantity) && quantity > 0 ? quantity : 0;
  const grossAmount = validQuantity * quote.price;
  const fee = calculateFee(grossAmount, account.feeEnabled);
  const total = type === "buy" ? grossAmount + fee : Math.max(0, grossAmount - fee);
  const position = account.positions[quote.symbol];
  const heldShares = position?.shares ?? 0;
  const averageCost = getAverageCost(position);
  const estimatedPnl =
    type === "sell" && heldShares > 0 ? total - averageCost * validQuantity : 0;

  const maxBuyQuantity = useMemo(() => {
    const price = quote.price;
    const unitCost = account.feeEnabled ? price * (1 + FEE_RATE) : price;
    return Math.max(0, Math.floor((account.cash / unitCost) * 1e6) / 1e6);
  }, [account.cash, account.feeEnabled, quote.price]);

  const applyPreset = (preset) => {
    if (preset === "max") {
      setQuantityInput(
        type === "buy"
          ? String(maxBuyQuantity)
          : String(Math.floor(heldShares * 1e6) / 1e6),
      );
    } else if (type === "buy") {
      const raw = (account.cash * preset) / quote.price;
      const affordable = Math.min(raw, maxBuyQuantity);
      setQuantityInput(String(Math.floor(affordable * 1e6) / 1e6));
    } else {
      setQuantityInput(String(Math.floor(heldShares * preset * 1e6) / 1e6));
    }
    setError("");
  };

  const submit = (event) => {
    event.preventDefault();
    const result = executeTrade(account, quote, {
      type,
      quantity: quantityInput,
    });

    if (!result.ok) {
      setError(result.error);
      return;
    }
    onSuccess(result);
  };

  return (
    <Modal
      eyebrow={`${quote.symbol} · 最新報價 ${formatCurrency(quote.price)}`}
      title="建立模擬委託"
      onClose={onClose}
    >
      <div className="segmented-control" aria-label="委託方向">
        <button
          className={type === "buy" ? "active buy" : ""}
          type="button"
          onClick={() => {
            setType("buy");
            setError("");
          }}
        >
          <ArrowDownLeft size={17} />
          買入
        </button>
        <button
          className={type === "sell" ? "active sell" : ""}
          type="button"
          onClick={() => {
            setType("sell");
            setError("");
          }}
        >
          <ArrowUpRight size={17} />
          賣出
        </button>
      </div>

      <form onSubmit={submit}>
        <label className="field-label" htmlFor="order-quantity">
          股數
          <span>支援小數股，最多 {MAX_DECIMALS} 位小數</span>
        </label>
        <div className={`quantity-field ${error ? "has-error" : ""}`}>
          <input
            id="order-quantity"
            autoFocus
            inputMode="decimal"
            type="number"
            min="0"
            step="0.000001"
            placeholder="0.00"
            value={quantityInput}
            onChange={(event) => {
              setQuantityInput(event.target.value);
              setError("");
            }}
          />
          <span>股</span>
        </div>

        <div className="preset-row">
          {[0.25, 0.5, 0.75, 1].map((preset) => (
            <button
              type="button"
              key={preset}
              onClick={() => applyPreset(preset)}
              disabled={type === "sell" && heldShares <= 0}
            >
              {preset === 1 ? "最大" : `${preset * 100}%`}
            </button>
          ))}
        </div>

        <div className="order-balance-line">
          <span>{type === "buy" ? "可用現金" : "目前持有"}</span>
          <strong>
            {type === "buy"
              ? formatCurrency(account.cash)
              : `${formatQuantity(heldShares)} 股`}
          </strong>
        </div>

        <div className="order-summary">
          <div>
            <span>預估成交金額</span>
            <strong>{formatCurrency(grossAmount)}</strong>
          </div>
          <div>
            <span>
              手續費 {account.feeEnabled ? `(${FEE_RATE * 100}%)` : "（已關閉）"}
            </span>
            <strong>{formatCurrency(fee)}</strong>
          </div>
          {type === "sell" && validQuantity > 0 && heldShares > 0 && (
            <div>
              <span>預估已實現損益</span>
              <strong className={estimatedPnl >= 0 ? "positive" : "negative"}>
                {formatCurrency(estimatedPnl)} ({formatPercent(
                  averageCost > 0 ? (estimatedPnl / (averageCost * validQuantity)) * 100 : 0,
                )})
              </strong>
            </div>
          )}
          <div className="order-total">
            <span>{type === "buy" ? "預估支出" : "預估入帳"}</span>
            <strong>{formatCurrency(total)}</strong>
          </div>
        </div>

        {error && (
          <div className="inline-error" role="alert">
            <Info size={17} />
            <span>{error}</span>
          </div>
        )}

        <button className={`primary-action primary-action--${type}`} type="submit">
          {type === "buy" ? "確認買入" : "確認賣出"} {validQuantity > 0 && formatQuantity(validQuantity)} 股
        </button>
        <p className="modal-note">
          <ShieldCheck size={14} />
          模擬委託會立即以最新報價成交，不會送往證券交易所。
        </p>
      </form>
    </Modal>
  );
}
