import { describe, expect, it } from 'vitest';
import { suggestedValues, toFormError } from '../../app/internal/delivery/zones/_components/zone-format';
import { ApiError } from '../../lib/api-client';
import { deliveryZoneFormSchema, deliveryZoneSchema, updateDeliveryZoneSchema } from '../../schema/delivery-zone';
import type { DeliveryZoneRow } from '../../types/delivery-zone';

const row = (over: Partial<DeliveryZoneRow> = {}): DeliveryZoneRow => ({
  id: 'z', branchId: 'b', name: 'Near', fromKm: 0, radiusKm: 0.56, feeModel: 'distance', flatFeeCents: null,
  baseFeeCents: 4900, perKmCents: 1000, freeAboveCents: null, minOrderCents: 0, etaMins: 45, isActive: true, ...over,
});
const api = { branchId: '00000000-0000-4000-8000-000000000001', name: 'Z', radiusKm: 5, feeModel: 'flat', flatFeeCents: 9000, etaMins: 45 };

describe('suggested zone values', () => {
  it('suggests an outer ring that passes the form (no float tail)', () => {
    const values = suggestedValues(null, [row()], 'Matti');
    expect(values.radiusKm).toBe('4.56');
    expect(deliveryZoneFormSchema.safeParse(values).success).toBe(true);
  });

  it('opens a saved tiers zone as base + per km, which the form accepts', () => {
    const values = suggestedValues(row({ feeModel: 'tiers' }), [], 'Matti');
    expect(values.feeModel).toBe('distance');
    expect(deliveryZoneFormSchema.safeParse(values).success).toBe(true);
  });
});

describe('free-above of zero', () => {
  it('is stored as none by the API schemas', () => {
    expect(deliveryZoneSchema.parse({ ...api, freeAboveCents: 0 }).freeAboveCents).toBeNull();
    expect(updateDeliveryZoneSchema.parse({ freeAboveCents: 0 }).freeAboveCents).toBeNull();
    expect('freeAboveCents' in updateDeliveryZoneSchema.parse({ name: 'x' })).toBe(false);
  });

  it('is sent as none by the form', () => {
    const values = { ...suggestedValues(null, [], 'Matti'), freeAbove: '0' };
    expect(deliveryZoneFormSchema.parse(values).freeAboveCents).toBeNull();
  });
});

describe('tiers', () => {
  it('cannot be chosen when creating or editing', () => {
    const tiers = { ...api, feeModel: 'tiers', baseFeeCents: 100, perKmCents: 100 };
    expect(deliveryZoneSchema.safeParse(tiers).success).toBe(false);
    expect(updateDeliveryZoneSchema.safeParse({ feeModel: 'tiers' }).success).toBe(false);
  });
});

describe('server field errors', () => {
  it('are renamed from the API names to the form names', () => {
    const err = toFormError(new ApiError(400, 'VALIDATION', 'bad', { baseFeeCents: ['Required'], minOrderCents: ['Too large'], radiusKm: ['No'] }));
    expect((err as ApiError).fields).toEqual({ baseFee: ['Required'], minOrder: ['Too large'], radiusKm: ['No'] });
  });

  it('leaves other errors alone', () => {
    const other = new Error('offline');
    expect(toFormError(other)).toBe(other);
  });
});
