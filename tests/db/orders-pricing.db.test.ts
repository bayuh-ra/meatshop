// Server-authoritative order pricing against a real Postgres (Neon "test" branch).
// Everything created here is tagged with STAMP and removed in afterAll.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/db';
import { HttpError } from '../../lib/http';
import { priceOrder } from '../../lib/orders/pricing';
import type { PlaceOrderInput } from '../../schema/orders';

const STAMP = Date.now().toString();
const TAG = `ZZ orders-pricing ${STAMP}`;
const CODE = `OP${STAMP.slice(-6)}`;

let branchId: string;
let catId: string;
let pFlat: string; // non-weight product, 100.00 each
let pWeighed: string; // sold by weight, 500.00 / kg
let cutId: string; // per_kg cut, 40.00 / kg
let zoneId: string;

async function failure(p: Promise<unknown>): Promise<HttpError> {
  const err = await p.then(() => null, (e: unknown) => e);
  expect(err).toBeInstanceOf(HttpError);
  return err as HttpError;
}

const place = (over: Partial<PlaceOrderInput>): PlaceOrderInput => ({
  idempotencyKey: crypto.randomUUID(),
  branchId,
  fulfillment: 'delivery',
  paymentMethod: 'cod',
  slot: 'Today 2:00-3:00 PM',
  lines: [],
  ...over,
});

beforeAll(async () => {
  const b = await prisma.branch.create({
    data: { code: `${CODE}B`, name: `${TAG} branch`, phone: '09170000000', status: 'paused', deliveryEnabled: true, pickupEnabled: true },
    select: { id: true },
  });
  branchId = b.id;
  const c = await prisma.category.create({ data: { name: `${TAG} cat`, slug: `zz-op-${STAMP}`, sortOrder: 9000, color: '#e10600' }, select: { id: true } });
  catId = c.id;

  const flat = await prisma.product.create({
    data: {
      sku: `${CODE}F`, name: `${TAG} flat`, posName: `${TAG} flat`, unit: 'piece', soldByWeight: false, storage: 'fresh',
      specialDiscountEligible: false, isActive: true,
      productCategories: { create: { categoryId: catId } },
      branchProducts: { create: [{ branchId, priceCents: 10000, isAvailable: true, reorderPoint: 0 }] },
    },
    select: { id: true },
  });
  pFlat = flat.id;

  const weighed = await prisma.product.create({
    data: {
      sku: `${CODE}W`, name: `${TAG} weighed`, posName: `${TAG} weighed`, unit: 'kg', soldByWeight: true, storage: 'fresh',
      specialDiscountEligible: true, isActive: true,
      productCategories: { create: { categoryId: catId } },
      branchProducts: { create: [{ branchId, priceCents: 50000, isAvailable: true, reorderPoint: 0 }] },
    },
    select: { id: true },
  });
  pWeighed = weighed.id;

  const cut = await prisma.cutOption.create({ data: { name: `${TAG} cut`, feeCents: 4000, feeType: 'per_kg', prepMins: 5, isActive: true }, select: { id: true } });
  cutId = cut.id;

  const zone = await prisma.deliveryZone.create({
    data: { branchId, name: `${TAG} zone`, fromKm: 0, radiusKm: 5, feeModel: 'flat', flatFeeCents: 9000, minOrderCents: 0, etaMins: 45, isActive: true },
    select: { id: true },
  });
  zoneId = zone.id;
});

afterAll(async () => {
  // An undefined id would drop its filter and empty the whole table.
  if (!branchId || !pFlat || !pWeighed || !cutId || !catId) return;
  await prisma.deliveryZone.deleteMany({ where: { branchId } });
  await prisma.branchProduct.deleteMany({ where: { productId: { in: [pFlat, pWeighed] } } });
  await prisma.productCategory.deleteMany({ where: { productId: { in: [pFlat, pWeighed] } } });
  await prisma.product.deleteMany({ where: { id: { in: [pFlat, pWeighed] } } });
  await prisma.cutOption.deleteMany({ where: { id: cutId } });
  await prisma.category.deleteMany({ where: { id: catId } });
  await prisma.branch.deleteMany({ where: { id: branchId } });
});

describe('priceOrder', () => {
  it('prices flat + weighted lines with a per-kg cut and flat delivery', async () => {
    const priced = await priceOrder(prisma, place({
      lines: [
        { productId: pFlat, qty: 2 },
        { productId: pWeighed, qty: 1, weightKg: 1.5, cutId },
      ],
    }));

    // flat: 100.00 x 2 = 200.00
    const flatLine = priced.items.find((l) => l.productId === pFlat)!;
    expect(flatLine.unitPriceCents).toBe(10000);
    expect(flatLine.quantity).toBe(2);
    expect(flatLine.lineSubtotalCents).toBe(20000);
    expect(flatLine.cutFeeCents).toBe(0);
    expect(flatLine.finalPriceCents).toBe(20000);

    // weighed: 500.00/kg x 1.5 = 750.00 ; cut 40.00/kg x 1.5 = 60.00
    const wLine = priced.items.find((l) => l.productId === pWeighed)!;
    expect(wLine.unitPriceCents).toBe(50000);
    expect(wLine.soldByWeight).toBe(true);
    expect(wLine.quantity).toBe(1);
    expect(wLine.lineSubtotalCents).toBe(75000);
    expect(wLine.cutFeeCents).toBe(6000);
    expect(wLine.finalPriceCents).toBe(81000);

    expect(priced.subtotalCents).toBe(95000);
    expect(priced.cutFeesCents).toBe(6000);
    expect(priced.deliveryFeeCents).toBe(9000);
    expect(priced.storeDiscountCents).toBe(0);
    expect(priced.specialDiscountCents).toBe(0);
    expect(priced.deliveryZoneId).toBe(zoneId);
    expect(priced.totalCents).toBe(110000);
  });

  it('charges no delivery fee for pickup', async () => {
    const priced = await priceOrder(prisma, place({ fulfillment: 'pickup', paymentMethod: 'pay_at_pickup', lines: [{ productId: pFlat, qty: 1 }] }));
    expect(priced.deliveryFeeCents).toBe(0);
    expect(priced.deliveryZoneId).toBeNull();
    expect(priced.totalCents).toBe(10000);
  });

  it('rejects a product not sold at the branch', async () => {
    const err = await failure(priceOrder(prisma, place({ lines: [{ productId: crypto.randomUUID(), qty: 1 }] })));
    expect(err.status).toBe(404);
  });
});
