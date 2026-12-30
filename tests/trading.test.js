import test from "node:test";
import assert from "node:assert/strict";
import {
  createInitialAccount,
  executeTrade,
  getPortfolioMetrics,
  setCashBalance,
} from "../src/lib/trading.js";

const quote = { symbol: "AAPL", price: 100 };

test("買入會扣除股款與 0.1% 手續費並建立持倉", () => {
  const account = createInitialAccount();
  const result = executeTrade(account, quote, { type: "buy", quantity: "10.5" });

  assert.equal(result.ok, true);
  assert.equal(result.account.positions.AAPL.shares, 10.5);
  assert.equal(result.account.positions.AAPL.costBasis, 1051.05);
  assert.equal(result.account.cash, 98948.95);
  assert.equal(result.account.transactions.length, 1);
});

test("買入超過現金會被拒絕且不改變帳戶", () => {
  const account = { ...createInitialAccount(), cash: 50 };
  const result = executeTrade(account, quote, { type: "buy", quantity: "1" });

  assert.equal(result.ok, false);
  assert.match(result.error, /現金不足/);
  assert.equal(account.cash, 50);
});

test("賣出超過持股會被拒絕", () => {
  const account = createInitialAccount();
  const result = executeTrade(account, quote, { type: "sell", quantity: "1" });

  assert.equal(result.ok, false);
  assert.match(result.error, /持股不足/);
});

test("完整買賣後保留已實現損益並移除空持倉", () => {
  const bought = executeTrade(createInitialAccount(), quote, {
    type: "buy",
    quantity: "2",
  }).account;
  const sold = executeTrade(
    bought,
    { symbol: "AAPL", price: 110 },
    { type: "sell", quantity: "2" },
  );

  assert.equal(sold.ok, true);
  assert.equal(sold.account.positions.AAPL, undefined);
  assert.equal(sold.account.realizedPnl, 19.58);
  assert.equal(sold.account.cash, 100019.58);
});

test("自訂現金不應製造虛假的累計損益", () => {
  const initial = createInitialAccount();
  const changed = setCashBalance(initial, "250000");
  const metrics = getPortfolioMetrics(changed.account, {});

  assert.equal(changed.ok, true);
  assert.equal(metrics.cumulativePnl, 0);
});

test("負數、空白與非數字現金會被驗證", () => {
  const account = createInitialAccount();
  assert.equal(setCashBalance(account, "").ok, false);
  assert.equal(setCashBalance(account, "-1").ok, false);
  assert.equal(setCashBalance(account, "abc").ok, false);
});
