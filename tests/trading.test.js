import test from "node:test";
import assert from "node:assert/strict";
import {
  createInitialAccount,
  executeTrade,
  getPortfolioMetrics,
  setCashBalance,
} from "../src/lib/trading.js";

const quote = { symbol: "AAPL", price: 100 };

test("Buying deducts the trade value and 0.1% fee and creates a position", () => {
  const account = createInitialAccount();
  const result = executeTrade(account, quote, { type: "buy", quantity: "10.5" });

  assert.equal(result.ok, true);
  assert.equal(result.account.positions.AAPL.shares, 10.5);
  assert.equal(result.account.positions.AAPL.costBasis, 1051.05);
  assert.equal(result.account.cash, 98948.95);
  assert.equal(result.account.transactions.length, 1);
});

test("Buying with insufficient cash is rejected without changing the account", () => {
  const account = { ...createInitialAccount(), cash: 50 };
  const result = executeTrade(account, quote, { type: "buy", quantity: "1" });

  assert.equal(result.ok, false);
  assert.match(result.error, /Insufficient cash/);
  assert.equal(account.cash, 50);
});

test("Selling more shares than held is rejected", () => {
  const account = createInitialAccount();
  const result = executeTrade(account, quote, { type: "sell", quantity: "1" });

  assert.equal(result.ok, false);
  assert.match(result.error, /Insufficient shares/);
});

test("A complete buy and sell records realized P&L and removes the empty position", () => {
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

test("Manual cash adjustments must not create artificial cumulative P&L", () => {
  const initial = createInitialAccount();
  const changed = setCashBalance(initial, "250000");
  const metrics = getPortfolioMetrics(changed.account, {});

  assert.equal(changed.ok, true);
  assert.equal(metrics.cumulativePnl, 0);
});

test("Negative, blank, and non-numeric cash values are rejected", () => {
  const account = createInitialAccount();
  assert.equal(setCashBalance(account, "").ok, false);
  assert.equal(setCashBalance(account, "-1").ok, false);
  assert.equal(setCashBalance(account, "abc").ok, false);
});
