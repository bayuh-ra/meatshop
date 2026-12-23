// Pure delivery-fee rules, shared by priceOrder (server) and the zone screen's fee calculator.
// All money is integer centavos.
import type { FeeModel } from '../../prisma/generated/enums';

export type LatLng = { lat: number; lng: number };

export type ZoneRule = {
  id: string;
  fromKm: number;
  radiusKm: number;
  feeModel: FeeModel;
  flatFeeCents: number | null;
  baseFeeCents: number | null;
  perKmCents: number | null;
  freeAboveCents: number | null;
  minOrderCents: number;
  isActive: boolean;
};

export type DeliveryFee = {
  deliveryFeeCents: number;
  deliveryZoneId: string | null;
  deliverable: boolean;
  belowMinOrder: boolean;
};

/** Straight-line distance in km, to 2 decimals (the precision of a zone's edges). */
export function haversineKm(a: LatLng, b: LatLng): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * 6371 * Math.asin(Math.sqrt(x)) * 100) / 100;
}

/**
 * The innermost active zone whose fromKm–radiusKm ring contains the distance.
 * An unknown distance (null) cannot rule any zone out, so the innermost active zone applies.
 */
export function pickZone<Z extends ZoneRule>(zones: readonly Z[], distanceKm: number | null): Z | undefined {
  return zones
    .filter((z) => z.isActive && (distanceKm === null || (distanceKm >= z.fromKm && distanceKm <= z.radiusKm)))
    .sort((a, b) => a.radiusKm - b.radiusKm || a.fromKm - b.fromKm)[0];
}

/**
 * Fee for a delivery order. `flat` charges the flat fee; `distance` (and, for now, `tiers`) charges
 * base + per km x distance, or the base fee alone when the distance is unknown.
 */
export function computeDeliveryFee(
  zones: readonly ZoneRule[],
  { distanceKm, subtotalCents }: { distanceKm: number | null; subtotalCents: number },
): DeliveryFee {
  const zone = pickZone(zones, distanceKm);
  if (!zone) return { deliveryFeeCents: 0, deliveryZoneId: null, deliverable: false, belowMinOrder: false };

  let fee =
    zone.feeModel === 'flat'
      ? (zone.flatFeeCents ?? 0)
      : (zone.baseFeeCents ?? zone.flatFeeCents ?? 0) + Math.round((zone.perKmCents ?? 0) * (distanceKm ?? 0));
  // 0 means "no free delivery", never "free for everyone".
  if (zone.freeAboveCents && subtotalCents >= zone.freeAboveCents) fee = 0;

  return { deliveryFeeCents: fee, deliveryZoneId: zone.id, deliverable: true, belowMinOrder: subtotalCents < zone.minOrderCents };
}
