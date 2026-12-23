// Pay per trip for the shop's own riders: a base amount plus a rate per km from the branch.
export const RIDER_PAY = { baseCents: 6000, perKmCents: 800 } as const;

/** Rounded to a whole peso per trip, so a trip list always adds up to its total. */
export const riderPayCents = (km: number): number => Math.round((RIDER_PAY.baseCents + RIDER_PAY.perKmCents * km) / 100) * 100;
