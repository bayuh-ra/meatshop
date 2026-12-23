// Text and range helpers shared by the zone list and the zone form.
import { ApiError } from '../../../../../lib/api-client';
import type { DeliveryZoneFormValues } from '../../../../../schema/delivery-zone';
import type { DeliveryZoneRow } from '../../../../../types/delivery-zone';

/** Centavos → "₱49" or "₱60.10". */
export const money = (cents: number) =>
  `₱${(cents / 100).toLocaleString('en-PH', { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

export const rangeText = (z: { fromKm: number; radiusKm: number }) => `${z.fromKm}–${z.radiusKm} km`;

export const feeSummary = (z: DeliveryZoneRow) =>
  z.feeModel === 'flat' ? `${money(z.flatFeeCents ?? 0)} flat` : `${money(z.baseFeeCents ?? 0)} + ${money(z.perKmCents ?? 0)}/km`;

/** Another active zone whose km range overlaps [from, to] (edges may touch). */
export const overlapping = (zones: DeliveryZoneRow[], selfId: string | undefined, from: number, to: number) =>
  zones.find((o) => o.id !== selfId && o.isActive && from < o.radiusKm && to > o.fromKm);

const pesos = (cents: number | null) => (cents === null ? '' : String(cents / 100));

/** The saved zone, or suggested values: a first ring, then an outer ring past the farthest one. */
export function suggestedValues(zone: DeliveryZoneRow | null, zones: DeliveryZoneRow[], branchName: string): DeliveryZoneFormValues {
  if (zone) {
    return {
      name: zone.name,
      fromKm: String(zone.fromKm),
      radiusKm: String(zone.radiusKm),
      // tiers is charged as base + per km and can no longer be chosen
      feeModel: zone.feeModel === 'flat' ? 'flat' : 'distance',
      flatFee: pesos(zone.flatFeeCents),
      baseFee: pesos(zone.baseFeeCents),
      perKm: pesos(zone.perKmCents),
      minOrder: pesos(zone.minOrderCents),
      freeAbove: pesos(zone.freeAboveCents),
      etaMins: String(zone.etaMins),
      isActive: zone.isActive,
    };
  }
  const maxKm = zones.length ? Math.max(...zones.map((z) => z.radiusKm)) : 0;
  const outer = maxKm > 0;
  const toKm = Math.round((maxKm + 4) * 100) / 100;
  return {
    name: outer ? `Outer barangays ${maxKm}–${toKm} km` : `${branchName} 0–6 km`,
    fromKm: String(maxKm),
    radiusKm: String(outer ? toKm : 6),
    feeModel: 'distance',
    flatFee: '',
    baseFee: outer ? '69' : '49',
    perKm: '10',
    minOrder: outer ? '800' : '500',
    freeAbove: outer ? '3000' : '2500',
    etaMins: outer ? '60' : '45',
    isActive: true,
  };
}

const FORM_NAMES: Record<string, string> = {
  flatFeeCents: 'flatFee', baseFeeCents: 'baseFee', perKmCents: 'perKm', minOrderCents: 'minOrder', freeAboveCents: 'freeAbove',
};

/** An API error with its field names (centavos) renamed to the form's (pesos). */
export function toFormError(err: unknown): unknown {
  if (!(err instanceof ApiError) || !err.fields) return err;
  const fields = Object.fromEntries(Object.entries(err.fields).map(([k, v]) => [FORM_NAMES[k] ?? k, v]));
  return new ApiError(err.status, err.code, err.message, fields);
}
