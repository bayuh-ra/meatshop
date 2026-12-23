// Delivery-fee math: the pure rules, then priceOrder wired to a fake database (no real DB).
import { describe, expect, it, vi } from 'vitest';
import { computeDeliveryFee, haversineKm, type ZoneRule } from '../delivery-fee';
import { priceOrder } from '../pricing';
import type { PlaceOrderInput } from '../../../schema/orders';

// priceOrder takes the database as an argument; this stops the app's real client from loading.
vi.mock('../../db', () => ({ prisma: {} }));

const zone = (over: Partial<ZoneRule> = {}): ZoneRule => ({
  id: 'z1', fromKm: 0, radiusKm: 5, feeModel: 'flat', flatFeeCents: 9000, baseFeeCents: null, perKmCents: null,
  freeAboveCents: null, minOrderCents: 0, isActive: true, ...over,
});
const distanceZone = (over: Partial<ZoneRule> = {}) => zone({ feeModel: 'distance', flatFeeCents: null, baseFeeCents: 4900, perKmCents: 1000, ...over });

describe('haversineKm', () => {
  it('is zero for the same point', () => {
    expect(haversineKm({ lat: 6.75, lng: 125.35 }, { lat: 6.75, lng: 125.35 })).toBe(0);
  });
  it('measures 0.01 degree of latitude as about 1.11 km', () => {
    expect(haversineKm({ lat: 6.75, lng: 125.35 }, { lat: 6.76, lng: 125.35 })).toBe(1.11);
  });
});

describe('computeDeliveryFee', () => {
  it('charges the flat fee', () => {
    expect(computeDeliveryFee([zone()], { distanceKm: 2, subtotalCents: 10000 })).toEqual({
      deliveryFeeCents: 9000, deliveryZoneId: 'z1', deliverable: true, belowMinOrder: false,
    });
  });

  it('charges base + per km x distance', () => {
    expect(computeDeliveryFee([distanceZone()], { distanceKm: 2.5, subtotalCents: 10000 }).deliveryFeeCents).toBe(7400);
  });

  it('computes a tiers zone the same way as distance', () => {
    expect(computeDeliveryFee([distanceZone({ feeModel: 'tiers' })], { distanceKm: 2.5, subtotalCents: 10000 }).deliveryFeeCents).toBe(7400);
  });

  it('charges only the base fee when the distance is unknown', () => {
    const r = computeDeliveryFee([distanceZone()], { distanceKm: null, subtotalCents: 10000 });
    expect(r).toMatchObject({ deliveryFeeCents: 4900, deliveryZoneId: 'z1', deliverable: true });
  });

  it('is free from the free-above amount, not one centavo below', () => {
    const zones = [zone({ freeAboveCents: 100000 })];
    expect(computeDeliveryFee(zones, { distanceKm: 1, subtotalCents: 99999 }).deliveryFeeCents).toBe(9000);
    expect(computeDeliveryFee(zones, { distanceKm: 1, subtotalCents: 100000 }).deliveryFeeCents).toBe(0);
  });

  it('flags a subtotal below the zone minimum', () => {
    const zones = [zone({ minOrderCents: 50000 })];
    expect(computeDeliveryFee(zones, { distanceKm: 1, subtotalCents: 49999 }).belowMinOrder).toBe(true);
    expect(computeDeliveryFee(zones, { distanceKm: 1, subtotalCents: 50000 }).belowMinOrder).toBe(false);
  });

  it('is not deliverable outside every zone, or inside only an inactive one', () => {
    const none = { deliveryFeeCents: 0, deliveryZoneId: null, deliverable: false, belowMinOrder: false };
    expect(computeDeliveryFee([zone()], { distanceKm: 5.01, subtotalCents: 1 })).toEqual(none);
    expect(computeDeliveryFee([zone({ isActive: false })], { distanceKm: 1, subtotalCents: 1 })).toEqual(none);
    expect(computeDeliveryFee([], { distanceKm: null, subtotalCents: 1 })).toEqual(none);
  });

  it('picks the innermost active zone whose ring contains the distance', () => {
    const zones = [
      zone({ id: 'outer', fromKm: 5, radiusKm: 10, flatFeeCents: 15000 }),
      zone({ id: 'wide', fromKm: 0, radiusKm: 8, flatFeeCents: 12000 }),
      zone({ id: 'inner', fromKm: 0, radiusKm: 5 }),
    ];
    const at = (distanceKm: number) => computeDeliveryFee(zones, { distanceKm, subtotalCents: 1 }).deliveryZoneId;
    expect(at(3)).toBe('inner');
    expect(at(6)).toBe('wide');
    expect(at(9)).toBe('outer');
  });
});

describe('priceOrder delivery fee', () => {
  const fakeDb = (zones: ZoneRule[], coords: { latitude: number; longitude: number } | null = { latitude: 6.75, longitude: 125.35 }) =>
    ({
      branchProduct: {
        findUnique: async () => ({
          id: 'bp1', priceCents: 10000, isAvailable: true,
          product: { id: 'p1', name: 'Item', sku: 'S1', soldByWeight: false, estWeightG: null, specialDiscountEligible: false, productCategories: [] },
        }),
      },
      deliveryZone: { findMany: async () => zones },
      branch: { findUnique: async () => ({ address: coords }) },
    }) as unknown as Parameters<typeof priceOrder>[0];

  const order = (over: Partial<PlaceOrderInput> = {}): PlaceOrderInput => ({
    idempotencyKey: '00000000-0000-4000-8000-000000000001', branchId: 'b1', fulfillment: 'delivery', paymentMethod: 'cod',
    slot: 'Today 2:00-3:00 PM', lines: [{ productId: 'p1', qty: 2 }], deliveryAddress: { lat: 6.76, lng: 125.35 }, ...over,
  });

  it('measures from the branch address to the order address', async () => {
    const p = await priceOrder(fakeDb([distanceZone()]), order());
    // 1.11 km x 10.00 = 11.10, plus 49.00
    expect(p).toMatchObject({ deliveryFeeCents: 6010, deliveryZoneId: 'z1', deliverable: true, belowMinOrder: false, totalCents: 26010 });
  });

  it('flags an address outside all zones without throwing', async () => {
    const p = await priceOrder(fakeDb([distanceZone()]), order({ deliveryAddress: { lat: 7.5, lng: 125.35 } }));
    expect(p).toMatchObject({ deliveryFeeCents: 0, deliveryZoneId: null, deliverable: false, totalCents: 20000 });
  });

  it('flags an order below the zone minimum', async () => {
    const p = await priceOrder(fakeDb([zone({ minOrderCents: 50000 })]), order());
    expect(p.belowMinOrder).toBe(true);
  });

  it('falls back to the base fee when the branch has no coordinates', async () => {
    const p = await priceOrder(fakeDb([distanceZone()], null), order());
    expect(p).toMatchObject({ deliveryFeeCents: 4900, deliverable: true });
  });

  it('charges nothing and raises no flags for pickup', async () => {
    const p = await priceOrder(fakeDb([zone({ minOrderCents: 50000 })]), order({ fulfillment: 'pickup' }));
    expect(p).toMatchObject({ deliveryFeeCents: 0, deliveryZoneId: null, deliverable: true, belowMinOrder: false });
  });
});

describe('free-above of zero', () => {
  it('means no free delivery, not free for everyone', () => {
    expect(computeDeliveryFee([zone({ freeAboveCents: 0 })], { distanceKm: 1, subtotalCents: 100 }).deliveryFeeCents).toBe(9000);
  });
});

describe('priceOrder lines with a quantity', () => {
  const fakeDb = (soldByWeight: boolean) =>
    ({
      branchProduct: {
        findUnique: async () => ({
          id: 'bp1', priceCents: 40000, isAvailable: true,
          product: { id: 'p1', name: 'Item', sku: 'S1', soldByWeight, estWeightG: null, specialDiscountEligible: false, productCategories: [] },
        }),
      },
      cutOption: { findUnique: async () => ({ id: 'c1', name: 'Cubes', isActive: true, feeType: 'per_kg', feeCents: 2000, prepMins: 0 }) },
    }) as unknown as Parameters<typeof priceOrder>[0];
  const price = (soldByWeight: boolean) =>
    priceOrder(fakeDb(soldByWeight), { branchId: 'b1', fulfillment: 'pickup', lines: [{ productId: 'p1', qty: 3, weightKg: 0.5, cutId: 'c1' }] });

  it('charges a weighed line, and its per-kg cut, for every pack', async () => {
    const p = await price(true);
    expect(p).toMatchObject({ subtotalCents: 60000, cutFeesCents: 3000, totalCents: 63000 });
    expect(p.items[0].quantity).toBe(3);
  });

  it('ignores a weight sent for goods that are not sold by weight', async () => {
    // Otherwise a tiny weight would shrink a per-kg cut fee; each piece counts as 1 kg.
    const p = await price(false);
    expect(p).toMatchObject({ subtotalCents: 120000, cutFeesCents: 6000 });
  });
});
