import { useState } from "react";
import { AlertCircle, WalletCards } from "lucide-react";
import Modal from "./Modal.jsx";
import { formatCurrency } from "../lib/format.js";
import { setCashBalance } from "../lib/trading.js";

export default function BalanceModal({ account, onClose, onSave }) {
  const [value, setValue] = useState(String(account.cash));
  const [error, setError] = useState("");

  const submit = (event) => {
    event.preventDefault();
    const result = setCashBalance(account, value);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onSave(result.account);
  };

  return (
    <Modal eyebrow="ACCOUNT SETTINGS" title="Adjust cash balance" onClose={onClose}>
      <div className="balance-preview">
        <div className="balance-preview-icon">
          <WalletCards size={22} />
        </div>
        <div>
          <span>Current cash</span>
          <strong>{formatCurrency(account.cash)}</strong>
        </div>
      </div>

      <form onSubmit={submit}>
        <label className="field-label" htmlFor="cash-balance">
          New cash balance (USD)
          <span>Must be a number greater than 0</span>
        </label>
        <div className={`balance-input ${error ? "has-error" : ""}`}>
          <span>$</span>
          <input
            id="cash-balance"
            autoFocus
            inputMode="decimal"
            type="text"
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
              setError("");
            }}
            placeholder="100000.00"
          />
          <em>USD</em>
        </div>
        {error && (
          <div className="inline-error" role="alert">
            <AlertCircle size={17} />
            <span>{error}</span>
          </div>
        )}
        <p className="balance-explanation">
          Manual cash changes are treated as deposits or withdrawals and do not
          count as investment P&L. Positions and transaction history are not affected.
        </p>
        <button className="primary-action primary-action--buy" type="submit">
          Apply new balance
        </button>
      </form>
    </Modal>
  );
}
