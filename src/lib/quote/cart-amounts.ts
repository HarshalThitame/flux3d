import { roundMoney } from "./pricing-waterfall";

export function normalizeNumber(value: number, field: string) {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`Invalid ${field}.`);
  }

  return value;
}

export function allocateAmount(total: number, bases: number[]) {
  if (bases.length === 0) {
    return [];
  }

  const safeTotal = roundMoney(total);
  const safeBases = bases.map((base) => Math.max(0, base));
  const baseSum = safeBases.reduce((sum, value) => sum + value, 0);

  if (safeTotal === 0) {
    return bases.map(() => 0);
  }

  if (baseSum === 0) {
    const equalShare = roundMoney(safeTotal / safeBases.length);
    let remaining = safeTotal;
    return safeBases.map((_, index) => {
      if (index === safeBases.length - 1) {
        return roundMoney(remaining);
      }
      const share = equalShare;
      remaining = roundMoney(remaining - share);
      return share;
    });
  }

  let remaining = safeTotal;

  return safeBases.map((base, index) => {
    if (index === safeBases.length - 1) {
      return roundMoney(remaining);
    }

    const share = roundMoney(safeTotal * (base / baseSum));
    remaining = roundMoney(remaining - share);
    return share;
  });
}
