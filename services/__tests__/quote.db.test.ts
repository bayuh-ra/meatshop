// The public price quote against a real Postgres (the Neon "test" branch): the breakdown, the lines it flags
// instead of throwing, and the minimum order. Everything hangs off a throwaway branch.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST } from '../../app/api/orders/quote/route';
import { prisma } from '../../lib/db';
import { effectiveSetting, effectiveSettingCents } from '../../lib/settings/effective';
import { quoteSchema } from '../../schema/quote';
import { quoteOrder } from '../quote';

const STAMP = Date.now().toString();
const TAG = `ZZ quote ${STAMP}`;
const CODE = `QT${STAMP.slice(-6)}`;
const PIN = { lat: 6.75, lng: 125.35 };

let branchId: string;
let addressId: string;
let catId: string;
let hiddenCatId: string;
let cutId: string;
const productIds: string[] = [];
const ids: Record<'piece' | 'meat' | 'inactive' | 'hidden' | 'free' | 'off' | 'empty' | 'expired', string> = {} as never;

type Seed = { price?: number; stock?: number; expiry?: string; isActive?: boolean; isAvailable?: boolean; soldByWeight?: boolean; categoryId?: string };

async function product(name: keyof typeof ids, o: Seed = {}) {
  const soldByWeight = o.soldByWeight ?? false;
  const p = await prisma.product.create({
    data: {
      sku: `${CODE}-${name}`, name: `${TAG} ${name}`, posName: `${TAG} ${name}`, unit: soldByWeight ? 'kg' : 'piece', soldByWeight,
      weightChoicesG: soldByWeight ? [500, 1000] : [], storage: 'fresh', specialDiscountEligible: false, isActive: o.isActive ?? true,
      productCategories: { create: { categoryId: o.categoryId ?? catId } },
      branchProducts: { create: [{ branchId, priceCents: o.price ?? 10000, isAvailable: o.isAvailable ?? true, reorderPoint: 0 }] },
    },
    select: { id: true, branchProducts: { select: { id: true } } },
  });
  ids[name] = p.id;
  productIds.push(p.id);
  const stock = o.stock ?? 100;
  if (stock > 0) {
    await prisma.inventoryBatch.create({
      data: { branchProductId: p.branchProducts[0].id, initialQuantity: stock, quantity: stock, expiryDate: new Date(`${o.expiry ?? '2099-01-01'}T00:00:00Z`), receivedAt: new Date() },
    });
  }
}

const quote = (lines: { productId: string; qty: number; weightKg?: number; cutId?: string }[], over: Record<string, unknown> = {}) =>
  quoteOrder(null, quoteSchema.parse({ branchId, fulfillment: 'delivery', deliveryAddress: { lat: PIN.lat + 0.01, lng: PIN.lng }, lines, ...over }));

beforeAll(async () => {
  const barangay = await prisma.psgcBarangay.findFirstOrThrow({ include: { city: { include: { province: true, region: true } } } });
  const { city } = barangay;
  const address = await prisma.address.create({
    data: {
      regionCode: city.region.code, regionName: city.region.name, provinceCode: city.province?.code, provinceName: city.province?.name,
      cityCode: city.code, cityName: city.name, barangayCode: barangay.code, barangayName: barangay.name,
      postalCode: '8002', streetAddress: TAG, latitude: PIN.lat, longitude: PIN.lng, isDefault: false,
    },
    select: { id: true },
  });
  addressId = address.id;
  const b = await prisma.branch.create({ data: { code: `${CODE}B`, name: `${TAG} branch`, addressId, phone: '09170000000', status: 'active', deliveryEnabled: true, pickupEnabled: true }, select: { id: true } });
  branchId = b.id;
  const cat = (suffix: string, isActive: boolean) =>
    prisma.category.create({ data: { name: `${TAG} ${suffix}`, slug: `zz-qt-${suffix}-${STAMP}`, sortOrder: 9000, color: '#e10600', isActive }, select: { id: true } });
  catId = (await cat('cat', true)).id;
  hiddenCatId = (await cat('hidden', false)).id;

  await product('piece', { stock: 5 });
  await product('meat', { price: 40000, soldByWeight: true, stock: 1500 });
  await product('inactive', { isActive: false });
  await product('hidden', { categoryId: hiddenCatId });
  await product('free', { price: 0 });
  await product('off', { isAvailable: false });
  await product('empty', { stock: 0 });
  await product('expired', { expiry: '2000-01-01' });

  const cut = await prisma.cutOption.create({ data: { name: `${TAG} cut`, feeCents: 1500, feeType: 'per_piece', prepMins: 5 }, select: { id: true } });
  cutId = cut.id;
  await prisma.productCutOption.create({ data: { productId: ids.piece, cutOptionId: cutId } });
  await prisma.deliveryZone.create({ data: { branchId, name: `${TAG} zone`, fromKm: 0, radiusKm: 5, feeModel: 'flat', flatFeeCents: 9000, minOrderCents: 15000, etaMins: 45, isActive: true } });
  await prisma.setting.create({ data: { key: 'minOrder', branchId, value: 250 } });
});

afterAll(async () => {
  // An undefined id would drop its filter and empty the whole table.
  if (!branchId || !cutId || !addressId) return prisma.$disconnect();
  await prisma.setting.deleteMany({ where: { branchId } });
  await prisma.inventoryBatch.deleteMany({ where: { branchProduct: { branchId } } });
  await prisma.branchProduct.deleteMany({ where: { branchId } });
  await prisma.productCategory.deleteMany({ where: { productId: { in: productIds } } });
  await prisma.productCutOption.deleteMany({ where: { productId: { in: productIds } } });
  await prisma.product.deleteMany({ where: { id: { in: productIds } } });
  await prisma.cutOption.deleteMany({ where: { id: cutId } });
  await prisma.category.deleteMany({ where: { id: { in: [catId, hiddenCatId] } } });
  await prisma.deliveryZone.deleteMany({ where: { branchId } });
  await prisma.branch.deleteMany({ where: { id: branchId } });
  await prisma.address.deleteMany({ where: { id: addressId } });
  await prisma.$disconnect();
});

describe('effectiveSetting', () => {
  const fake = (rows: { branchId: string | null; value: unknown }[]) => ({ setting: { findMany: async () => rows } }) as never;

  it('takes the branch row, then the shop-wide row, then the default', async () => {
    const shop = { branchId: null, value: 300 };
    expect(await effectiveSetting(fake([shop, { branchId: 'b1', value: 200 }]), 'minOrder', 'b1')).toBe(200);
    expect(await effectiveSetting(fake([shop]), 'minOrder', 'b1')).toBe(300);
    expect(await effectiveSetting(fake([]), 'minOrder', 'b1')).toBe(500);
    expect(await effectiveSetting(fake([]), 'pay_cod', 'b1')).toBe(true);
  });

  it('turns stored pesos into cents, and only for money keys', async () => {
    expect(await effectiveSettingCents(prisma, 'minOrder', branchId)).toBe(25000);
    expect(await effectiveSettingCents(fake([]), 'codLimit', null)).toBe(500000);
    await expect(effectiveSettingCents(fake([]), 'maxItems', null)).rejects.toThrow('not a money setting');
  });
});

describe('quoteOrder', () => {
  it('returns the full breakdown for a valid cart', async () => {
    const q = await quote([{ productId: ids.piece, qty: 2, cutId }, { productId: ids.meat, qty: 1, weightKg: 0.5 }]);
    expect(q).toEqual({
      lines: [
        expect.objectContaining({ productId: ids.piece, cutId, cutName: expect.any(String), name: expect.any(String), available: true, unitCents: 10000, lineCents: 20000, estWeightG: null }),
        expect.objectContaining({ productId: ids.meat, weightKg: 0.5, name: expect.any(String), available: true, unitCents: 40000, lineCents: 20000, estWeightG: 500 }),
      ],
      subtotalCents: 40000, cutFeesCents: 3000, deliveryFeeCents: 9000, totalCents: 52000,
      deliverable: true, belowMinOrderCents: 0, minOrderCents: 25000,
    });
  });

  it('flags a pack weight that is no longer listed', async () => {
    const q = await quote([{ productId: ids.meat, qty: 1, weightKg: 0.75 }]);
    expect(q.lines[0]).toMatchObject({ available: false, reason: 'weight_unavailable' });
  });

  it.each(['inactive', 'hidden', 'free', 'off'] as const)('flags a %s product instead of throwing', async (name) => {
    const q = await quote([{ productId: ids.piece, qty: 3 }, { productId: ids[name], qty: 1 }]);
    expect(q.lines[1]).toEqual({ productId: ids[name], available: false, reason: 'unavailable', unitCents: 0, lineCents: 0, estWeightG: null });
    expect(q.lines[0].available).toBe(true);
    expect(q).toMatchObject({ subtotalCents: 30000, totalCents: 39000 });
  });

  it('flags a product that does not exist, and a cut the product does not offer', async () => {
    const q = await quote([{ productId: crypto.randomUUID(), qty: 1 }, { productId: ids.meat, qty: 1, weightKg: 0.5, cutId }]);
    expect(q.lines.map((l) => l.reason)).toEqual(['unavailable', 'cut_unavailable']);
    // Nothing can be bought, so there is nothing to charge for.
    expect(q).toMatchObject({ subtotalCents: 0, cutFeesCents: 0, deliveryFeeCents: 0, totalCents: 0 });
  });

  it('flags stock that is gone or expired', async () => {
    const q = await quote([{ productId: ids.empty, qty: 1 }, { productId: ids.expired, qty: 1 }]);
    expect(q.lines.map((l) => [l.available, l.reason])).toEqual([[false, 'out_of_stock'], [false, 'out_of_stock']]);
  });

  it('adds up the lines of one product before comparing with stock', async () => {
    const q = await quote([{ productId: ids.piece, qty: 3 }, { productId: ids.piece, qty: 3, cutId }]);
    expect(q.lines.map((l) => l.reason)).toEqual(['insufficient_stock', 'insufficient_stock']);
    expect(q.subtotalCents).toBe(0);
    expect((await quote([{ productId: ids.piece, qty: 5 }])).lines[0].available).toBe(true);
  });

  it('counts weighed stock in grams, quantity included', async () => {
    expect((await quote([{ productId: ids.meat, qty: 3, weightKg: 0.5 }])).lines[0].available).toBe(true);
    expect((await quote([{ productId: ids.meat, qty: 2, weightKg: 1 }])).lines[0].reason).toBe('insufficient_stock');
    expect((await quote([{ productId: ids.meat, qty: 1, weightKg: 1 }, { productId: ids.meat, qty: 2, weightKg: 0.5 }])).lines[1].reason).toBe('insufficient_stock');
  });

  it('says how much is missing from the higher of the shop and zone minimums', async () => {
    const delivery = await quote([{ productId: ids.piece, qty: 1, cutId }]);
    // Shop 250 beats the zone's 150; the cut fee does not count.
    expect(delivery).toMatchObject({ minOrderCents: 25000, belowMinOrderCents: 15000 });
    await prisma.deliveryZone.updateMany({ where: { branchId }, data: { minOrderCents: 60000 } });
    try {
      expect(await quote([{ productId: ids.piece, qty: 1 }])).toMatchObject({ minOrderCents: 60000, belowMinOrderCents: 50000 });
      expect(await quote([{ productId: ids.piece, qty: 1 }], { fulfillment: 'pickup', deliveryAddress: null })).toMatchObject({ minOrderCents: 25000, belowMinOrderCents: 15000, deliveryFeeCents: 0 });
    } finally {
      await prisma.deliveryZone.updateMany({ where: { branchId }, data: { minOrderCents: 15000 } });
    }
  });

  it('flags an address outside every zone', async () => {
    const q = await quote([{ productId: ids.piece, qty: 3 }], { deliveryAddress: { lat: PIN.lat + 0.5, lng: PIN.lng } });
    expect(q).toMatchObject({ deliverable: false, deliveryFeeCents: 0 });
  });

  it('needs no idempotency key, payment or slot, and takes no price from the client', () => {
    const body = { branchId, fulfillment: 'pickup', lines: [{ productId: ids.piece, qty: 1 }] };
    expect(quoteSchema.safeParse(body).success).toBe(true);
    expect(quoteSchema.safeParse({ ...body, totalCents: 1 }).success).toBe(false);
    expect(quoteSchema.safeParse({ ...body, lines: [] }).success).toBe(false);
  });
});

describe('POST /api/orders/quote', () => {
  const post = (body: unknown) => POST(new Request('http://localhost/api/orders/quote', { method: 'POST', body: JSON.stringify(body) }), {});

  it('quotes without a login and answers 400 for a bad cart', async () => {
    const ok = await post({ branchId, fulfillment: 'pickup', lines: [{ productId: ids.piece, qty: 1 }] });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ quote: { subtotalCents: 10000, totalCents: 10000 } });
    expect((await post({ branchId, fulfillment: 'pickup', lines: [] })).status).toBe(400);
  });
});
