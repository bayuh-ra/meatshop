// Text and range helpers shared by the zone list and the zone form.
import type { DeliveryZoneRow } from '@/types/delivery-zone';

/** Centavos → "₱49" or "₱60.10". */
export const money = (cents: number) =>
  `₱${(cents / 100).toLocaleString('en-PH', { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

export const rangeText = (z: { fromKm: number; radiusKm: number }) => `${z.fromKm}–${z.radiusKm} km`;

export const feeSummary = (z: DeliveryZoneRow) =>
  z.feeModel === 'flat' ? `${money(z.flatFeeCents ?? 0)} flat` : `${money(z.baseFeeCents ?? 0)} + ${money(z.perKmCents ?? 0)}/km`;

/** Another active zone whose km range overlaps [from, to] (edges may touch). */
export const overlapping = (zones: DeliveryZoneRow[], selfId: string | undefined, from: number, to: number) =>
  zones.find((o) => o.id !== selfId && o.isActive && from < o.radiusKm && to > o.fromKm);
