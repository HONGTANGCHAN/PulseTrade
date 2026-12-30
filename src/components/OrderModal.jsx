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
      eyebrow={`${quote.symbol} · Latest quote ${formatCurrency(quote.price)}`}
      title="Create paper order"
      onClose={onClose}
    >
      <div className="segmented-control" aria-label="Order side">
        <button
          className={type === "buy" ? "active buy" : ""}
          type="button"
          onClick={() => {
            setType("buy");
            setError("");
          }}
        >
          <ArrowDownLeft size={17} />
          Buy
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
          Sell
        </button>
      </div>

      <form onSubmit={submit}>
        <label className="field-label" htmlFor="order-quantity">
          Shares
          <span>Fractional shares supported, up to {MAX_DECIMALS} decimal places</span>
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
          <span>shares</span>
        </div>

        <div className="preset-row">
          {[0.25, 0.5, 0.75, 1].map((preset) => (
            <button
              type="button"
              key={preset}
              onClick={() => applyPreset(preset)}
              disabled={type === "sell" && heldShares <= 0}
            >
              {preset === 1 ? "Max" : `${preset * 100}%`}
            </button>
          ))}
        </div>

        <div className="order-balance-line">
          <span>{type === "buy" ? "Available cash" : "Shares held"}</span>
          <strong>
            {type === "buy"
              ? formatCurrency(account.cash)
              : `${formatQuantity(heldShares)} shares`}
          </strong>
        </div>

        <div className="order-summary">
          <div>
            <span>Estimated trade value</span>
            <strong>{formatCurrency(grossAmount)}</strong>
          </div>
          <div>
            <span>
              Fee {account.feeEnabled ? `(${FEE_RATE * 100}%)` : "(disabled)"}
            </span>
            <strong>{formatCurrency(fee)}</strong>
          </div>
          {type === "sell" && validQuantity > 0 && heldShares > 0 && (
            <div>
              <span>Estimated realized P&L</span>
              <strong className={estimatedPnl >= 0 ? "positive" : "negative"}>
                {formatCurrency(estimatedPnl)} ({formatPercent(
                  averageCost > 0 ? (estimatedPnl / (averageCost * validQuantity)) * 100 : 0,
                )})
              </strong>
            </div>
          )}
          <div className="order-total">
            <span>{type === "buy" ? "Estimated debit" : "Estimated proceeds"}</span>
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
          Confirm {type === "buy" ? "buy" : "sell"}{" "}
          {validQuantity > 0 && `${formatQuantity(validQuantity)} shares`}
        </button>
        <p className="modal-note">
          <ShieldCheck size={14} />
          Paper orders execute immediately at the latest quote and are never sent
          to an exchange.
        </p>
      </form>
    </Modal>
  );
}
