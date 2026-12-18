// When a delivery has to wait for someone with Inventory → Approve before its stock is added.

export const APPROVAL_LIMIT_KEY = 'receiving_approval_over_cents';
/** ₱20,000 */
export const DEFAULT_APPROVAL_LIMIT_CENTS = 2_000_000;

/** Only deliveries over the limit wait; exactly the limit posts straight away. A limit of 0 means every delivery waits. */
export const needsApproval = (totalCents: number, limitCents: number): boolean => limitCents === 0 || totalCents > limitCents;

/** Why a count cannot start: shown by the API and on the Count tab. */
export function waitingMessage(suppliers: string[]): string {
  const n = suppliers.length;
  return `Approve or reject the ${n} waiting ${n === 1 ? 'delivery' : 'deliveries'} first (${[...new Set(suppliers)].join(', ')}).`;
}

/** The limit as people say it: whole pesos, no decimals (the limit is always whole pesos). */
export const limitPeso = (cents: number) => `₱${Math.round(cents / 100).toLocaleString('en-PH')}`;

/** The line under the Receive page total. */
export const receiveRule = (totalCents: number, limitCents: number) =>
  needsApproval(totalCents, limitCents)
    ? `Over ${limitPeso(limitCents)}: saved for approval, stock is added once approved.`
    : `Up to ${limitPeso(limitCents)}: stock is added right away.`;
