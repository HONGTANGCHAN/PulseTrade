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
    <Modal eyebrow="帳戶設定" title="調整現金餘額" onClose={onClose}>
      <div className="balance-preview">
        <div className="balance-preview-icon">
          <WalletCards size={22} />
        </div>
        <div>
          <span>目前現金</span>
          <strong>{formatCurrency(account.cash)}</strong>
        </div>
      </div>

      <form onSubmit={submit}>
        <label className="field-label" htmlFor="cash-balance">
          新的現金餘額（USD）
          <span>須為大於 0 的數字</span>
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
          調整現金會視為帳戶存入或提出，不會計入你的投資損益；持倉與交易紀錄不受影響。
        </p>
        <button className="primary-action primary-action--buy" type="submit">
          套用新餘額
        </button>
      </form>
    </Modal>
  );
}
