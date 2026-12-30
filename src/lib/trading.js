import {
  DEFAULT_BALANCE,
  FEE_RATE,
  MAX_DECIMALS,
} from "../config.js";
import { getNewYorkDate } from "./format.js";

export function createInitialAccount() {
  return {
    cash: DEFAULT_BALANCE,
    positions: {},
    transactions: [],
    feeEnabled: true,
    netContributions: DEFAULT_BALANCE,
    realizedPnl: 0,
    dayStartDate: getNewYorkDate(),
    dayStartEquity: DEFAULT_BALANCE,
    lastPrices: {},
  };
}

function roundMoney(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function roundQuantity(value) {
  const factor = 10 ** MAX_DECIMALS;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function calculateFee(amount, feeEnabled) {
  return feeEnabled ? roundMoney(amount * FEE_RATE) : 0;
}

export function getAverageCost(position) {
  if (!position || position.shares <= 0) return 0;
  return position.costBasis / position.shares;
}

export function getPortfolioMetrics(account, quotes) {
  let holdingsValue = 0;

  for (const [symbol, position] of Object.entries(account.positions)) {
    const price = quotes[symbol]?.price ?? account.lastPrices[symbol] ?? 0;
    holdingsValue += position.shares * price;
  }

  const totalAssets = account.cash + holdingsValue;
  const cumulativePnl = totalAssets - account.netContributions;
  const todayPnl = totalAssets - account.dayStartEquity;

  return {
    holdingsValue,
    totalAssets,
    cumulativePnl,
    todayPnl,
  };
}

/**
 * 所有委託都先在這裡做純函式驗證，再產生新帳戶狀態。
 * 這樣可避免 UI 與實際扣款規則不一致，也能直接進行單元測試。
 */
export function executeTrade(account, quote, input) {
  const type = input.type;
  const quantity = roundQuantity(Number(input.quantity));
  const price = Number(quote?.price);

  if (type !== "buy" && type !== "sell") {
    return { ok: false, error: "委託方向無效。" };
  }
  if (!quote || !Number.isFinite(price) || price <= 0) {
    return { ok: false, error: "目前沒有可用的即時報價，請稍後再試。" };
  }
  if (!Number.isFinite(quantity) || quantity <= 0) {
    return { ok: false, error: "請輸入大於 0 的有效股數。" };
  }
  if (quantity > 1_000_000_000) {
    return { ok: false, error: "單筆委託股數不可超過 1,000,000,000 股。" };
  }

  const grossAmount = roundMoney(price * quantity);
  const fee = calculateFee(grossAmount, account.feeEnabled);
  const position = account.positions[quote.symbol];

  if (type === "buy") {
    const totalDebit = roundMoney(grossAmount + fee);
    if (totalDebit > account.cash + 1e-8) {
      return {
        ok: false,
        error: `現金不足：此筆交易需要 ${totalDebit.toLocaleString("en-US", {
          style: "currency",
          currency: "USD",
        })}，目前現金只有 ${account.cash.toLocaleString("en-US", {
          style: "currency",
          currency: "USD",
        })}。`,
      };
    }

    const nextPosition = position
      ? {
          shares: roundQuantity(position.shares + quantity),
          costBasis: roundMoney(position.costBasis + totalDebit),
        }
      : {
          shares: quantity,
          costBasis: totalDebit,
        };

    const transaction = {
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      symbol: quote.symbol,
      type,
      quantity,
      price,
      grossAmount,
      fee,
      netAmount: totalDebit,
    };

    return {
      ok: true,
      account: {
        ...account,
        cash: roundMoney(account.cash - totalDebit),
        positions: {
          ...account.positions,
          [quote.symbol]: nextPosition,
        },
        transactions: [transaction, ...account.transactions].slice(0, 500),
        lastPrices: {
          ...account.lastPrices,
          [quote.symbol]: price,
        },
      },
      transaction,
    };
  }

  const heldShares = position?.shares ?? 0;
  if (quantity > heldShares + 1e-9) {
    return {
      ok: false,
      error: `持股不足：目前持有 ${heldShares.toLocaleString("en-US", {
        maximumFractionDigits: 6,
      })} 股，無法賣出 ${quantity.toLocaleString("en-US", {
        maximumFractionDigits: 6,
      })} 股。`,
    };
  }

  const averageCost = getAverageCost(position);
  const netProceeds = roundMoney(grossAmount - fee);
  const remainingShares = roundQuantity(heldShares - quantity);
  const removedCostBasis = roundMoney(averageCost * quantity);
  const realizedTradePnl = roundMoney(netProceeds - removedCostBasis);
  const nextPositions = { ...account.positions };

  if (remainingShares <= 1e-9) {
    delete nextPositions[quote.symbol];
  } else {
    nextPositions[quote.symbol] = {
      shares: remainingShares,
      costBasis: roundMoney(Math.max(0, position.costBasis - removedCostBasis)),
    };
  }

  const transaction = {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    symbol: quote.symbol,
    type,
    quantity,
    price,
    grossAmount,
    fee,
    netAmount: netProceeds,
  };

  return {
    ok: true,
    account: {
      ...account,
      cash: roundMoney(account.cash + netProceeds),
      positions: nextPositions,
      transactions: [transaction, ...account.transactions].slice(0, 500),
      realizedPnl: roundMoney(account.realizedPnl + realizedTradePnl),
      lastPrices: {
        ...account.lastPrices,
        [quote.symbol]: price,
      },
    },
    transaction,
  };
}

export function setCashBalance(account, inputValue) {
  const value = Number(inputValue);
  if (inputValue === "" || !Number.isFinite(value) || value <= 0) {
    return { ok: false, error: "現金餘額必須是大於 0 的有效數字。" };
  }

  const nextCash = roundMoney(value);
  const difference = roundMoney(nextCash - account.cash);

  return {
    ok: true,
    account: {
      ...account,
      cash: nextCash,
      // 自訂現金視為存入／提出，調整績效基準但不製造虛假投資損益。
      netContributions: roundMoney(account.netContributions + difference),
      dayStartEquity: roundMoney(account.dayStartEquity + difference),
    },
  };
}

export function syncDayStart(account, currentEquity, currentDate = getNewYorkDate()) {
  if (account.dayStartDate === currentDate) return account;
  return {
    ...account,
    dayStartDate: currentDate,
    dayStartEquity: currentEquity,
  };
}
