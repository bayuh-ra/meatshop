import { haversineKm } from '../orders/delivery-fee';

// Pay per trip for the shop's own riders: a base amount plus a rate per km from the branch.
export const RIDER_PAY = { baseCents: 6000, perKmCents: 800 } as const;

/** Rounded to a whole peso per trip, so a trip list always adds up to its total. */
export const riderPayCents = (km: number): number => Math.round((RIDER_PAY.baseCents + RIDER_PAY.perKmCents * km) / 100) * 100;

/** Straight-line trip distance (1 decimal) from the branch to the drop-off, or null when either pin is missing. */
export function tripKm(from: { latitude: unknown; longitude: unknown } | null, deliveryAddress: unknown): number | null {
  const { lat, lng } = (deliveryAddress ?? {}) as { lat?: unknown; lng?: unknown };
  if (!from || typeof lat !== 'number' || typeof lng !== 'number') return null;
  return Math.round(haversineKm({ lat: Number(from.latitude), lng: Number(from.longitude) }, { lat, lng }) * 10) / 10;
}
