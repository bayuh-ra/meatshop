/** Share of the price that is left after cost, in percent. null when either is missing. */
export function marginPercent(priceCents: number | null, costCents: number | null): number | null {
  if (!priceCents || priceCents <= 0 || costCents === null) return null;
  return ((priceCents - costCents) / priceCents) * 100;
}
