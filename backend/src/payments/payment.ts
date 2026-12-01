// US 9: pricing for a completed parking session.
// Mocked provider (see docs/SCOPE.md) — no real money moves anywhere.
// The rate lives in one place so the team can change it in one edit.
export const PAYMENT_CURRENCY = "CZK";
export const PAYMENT_RATE_PER_HOUR_CZK = 100;

/**
 * The charge for a completed session: full hours, rounded up, so a 5-minute
 * car ride costs one hour. Callers must only pass a completed session
 * (exitTime set and later than entryTime).
 */
export function amountDueFor(entryTime: Date, exitTime: Date): number {
  const hours = (exitTime.getTime() - entryTime.getTime()) / (60 * 60 * 1000);
  return Math.max(1, Math.ceil(hours)) * PAYMENT_RATE_PER_HOUR_CZK;
}
