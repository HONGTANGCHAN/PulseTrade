import { STORAGE_KEY } from "../config.js";
import { createInitialAccount } from "./trading.js";

function isFinitePositive(value) {
  return Number.isFinite(value) && value > 0;
}

/**
 * localStorage may be edited manually or contain data from an older version.
 * Validate each layer during loading and recover safely to an empty account
 * when data is corrupted, preventing a blank screen.
 */
export function loadAccount() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialAccount();

    const parsed = JSON.parse(raw);
    if (
      !parsed ||
      typeof parsed !== "object" ||
      !Number.isFinite(parsed.cash) ||
      parsed.cash < 0 ||
      !Array.isArray(parsed.transactions) ||
      !parsed.positions ||
      typeof parsed.positions !== "object"
    ) {
      return createInitialAccount();
    }

    const initial = createInitialAccount();
    const positions = {};
    for (const [symbol, position] of Object.entries(parsed.positions)) {
      if (
        position &&
        isFinitePositive(position.shares) &&
        Number.isFinite(position.costBasis) &&
        position.costBasis >= 0
      ) {
        positions[symbol] = position;
      }
    }

    return {
      ...initial,
      ...parsed,
      positions,
      transactions: parsed.transactions.filter(
        (transaction) =>
          transaction &&
          typeof transaction.id === "string" &&
          typeof transaction.symbol === "string" &&
          Number.isFinite(transaction.quantity),
      ),
      feeEnabled: parsed.feeEnabled !== false,
      netContributions: Number.isFinite(parsed.netContributions)
        ? parsed.netContributions
        : initial.netContributions,
      realizedPnl: Number.isFinite(parsed.realizedPnl)
        ? parsed.realizedPnl
        : 0,
      dayStartEquity: Number.isFinite(parsed.dayStartEquity)
        ? parsed.dayStartEquity
        : parsed.cash,
      lastPrices:
        parsed.lastPrices && typeof parsed.lastPrices === "object"
          ? parsed.lastPrices
          : {},
    };
  } catch {
    return createInitialAccount();
  }
}

export function saveAccount(account) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(account));
}
