// Delivery orders the zones do not allow are refused (Neon "test" branch). Run through staff orders, which
// still take a typed address; a customer's own order goes to a saved address and hits the same check.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/email/send', () => ({ sendEmail: vi.fn().mockResolvedValue(undefined) }));

import { prisma } from '../../lib/db';
import { HttpError } from '../../lib/http';
import type { SessionUser } from '../../lib/auth/session';
import { createStaffOrder } from '../../services/orders';
import type { StaffOrderInput } from '../../schema/staff-order';

const STAMP = Date.now().toString();
const TAG = `ZZ orders-guard ${STAMP}`;
const CODE = `OG${STAMP.slice(-6)}`;
const PIN = { lat: 6.75, lng: 125.35 };

let pinned: string; // branch with a map pin and one 5 km zone, minimum 300.00
let unpinned: string; // branch without a pin, same zone
let zoneless: string; // branch without a pin or zones
let addressId: string;
let catId: string;
let productId: string;
let branchProductIds: string[] = [];
let customerId: string;
let staff: SessionUser;
const createdOrderIds: string[] = [];

const place = (branchId: string, over: Partial<StaffOrderInput> = {}): StaffOrderInput => ({
  customerId, channel: 'phone', idempotencyKey: crypto.randomUUID(), branchId, fulfillment: 'delivery', paymentMethod: 'cod',
  slot: 'Today 2:00-3:00 PM', lines: [{ productId, qty: 4 }], deliveryAddress: PIN, ...over,
});

async function refusal(input: StaffOrderInput): Promise<HttpError> {
  const err = await createStaffOrder(staff, input).then(
    (o) => { createdOrderIds.push(o.id); return null; },
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(HttpError);
  expect((err as HttpError).status).toBe(400);
  return err as HttpError;
}

async function accept(input: StaffOrderInput) {
  const order = await createStaffOrder(staff, input);
  createdOrderIds.push(order.id);
  return order;
}

beforeAll(async () => {
  customerId = (await prisma.customer.findFirstOrThrow({ where: { user: { status: 'active' } }, select: { id: true } })).id;
  const admin = await prisma.user.findFirstOrThrow({ where: { userType: 'super_admin' }, select: { id: true } });
  staff = { id: admin.id, email: '', userType: 'super_admin', status: 'active', roleId: null, branchId: null, roleScope: null };

  const barangay = await prisma.psgcBarangay.findFirstOrThrow({ select: { code: true, name: true, city: { select: { code: true, name: true, regionCode: true, region: { select: { name: true } } } } } });
  addressId = (await prisma.address.create({
    data: {
      regionCode: barangay.city.regionCode, regionName: barangay.city.region.name, cityCode: barangay.city.code, cityName: barangay.city.name,
      barangayCode: barangay.code, barangayName: barangay.name, postalCode: '8002', streetAddress: TAG,
      latitude: PIN.lat, longitude: PIN.lng, isDefault: false,
    },
    select: { id: true },
  })).id;

  const branch = async (suffix: string, extra: { addressId?: string } = {}) =>
    (await prisma.branch.create({
      data: { code: `${CODE}${suffix}`, name: `${TAG} ${suffix}`, phone: '09170000000', status: 'active', deliveryEnabled: true, pickupEnabled: true, settings: { create: { key: 'minOrder', value: 0 } }, ...extra },
      select: { id: true },
    })).id;
  pinned = await branch('P', { addressId });
  unpinned = await branch('U');
  zoneless = await branch('Z');

  await prisma.deliveryZone.createMany({
    data: [pinned, unpinned].map((branchId) => ({ branchId, name: `${TAG} zone`, fromKm: 0, radiusKm: 5, feeModel: 'flat' as const, flatFeeCents: 9000, minOrderCents: 30000, etaMins: 45, isActive: true })),
  });

  catId = (await prisma.category.create({ data: { name: `${TAG} cat`, slug: `zz-og-${STAMP}`, sortOrder: 9000, color: '#e10600' }, select: { id: true } })).id;
  const p = await prisma.product.create({
    data: {
      sku: `${CODE}S`, name: `${TAG} prod`, posName: `${TAG} prod`, unit: 'piece', soldByWeight: false, storage: 'fresh',
      specialDiscountEligible: false, isActive: true,
      productCategories: { create: { categoryId: catId } },
      branchProducts: { create: [pinned, unpinned, zoneless].map((branchId) => ({ branchId, priceCents: 10000, isAvailable: true, reorderPoint: 0 })) },
    },
    select: { id: true, branchProducts: { select: { id: true } } },
  });
  productId = p.id;
  branchProductIds = p.branchProducts.map((b) => b.id);
  await prisma.inventoryBatch.createMany({
    data: branchProductIds.map((branchProductId) => ({ branchProductId, initialQuantity: 100, quantity: 100, expiryDate: new Date('2099-01-01T00:00:00Z'), receivedAt: new Date() })),
  });
});

afterAll(async () => {
  // An undefined id would drop its filter and empty the whole table.
  if (!pinned || !unpinned || !zoneless || !productId || !catId || !addressId) return;
  const branches = [pinned, unpinned, zoneless];
  await prisma.notification.deleteMany({ where: { orderId: { in: createdOrderIds } } });
  await prisma.emailLog.deleteMany({ where: { orderId: { in: createdOrderIds } } });
  await prisma.auditLog.deleteMany({ where: { entity: 'order', entityId: { in: createdOrderIds } } });
  await prisma.inventoryMovement.deleteMany({ where: { branchProductId: { in: branchProductIds } } });
  await prisma.orderItem.deleteMany({ where: { orderId: { in: createdOrderIds } } });
  await prisma.orderEvent.deleteMany({ where: { orderId: { in: createdOrderIds } } });
  await prisma.order.deleteMany({ where: { id: { in: createdOrderIds } } });
  await prisma.inventoryBatch.deleteMany({ where: { branchProductId: { in: branchProductIds } } });
  await prisma.branchProduct.deleteMany({ where: { productId } });
  await prisma.productCategory.deleteMany({ where: { productId } });
  await prisma.product.deleteMany({ where: { id: productId } });
  await prisma.category.deleteMany({ where: { id: catId } });
  await prisma.deliveryZone.deleteMany({ where: { branchId: { in: branches } } });
  await prisma.setting.deleteMany({ where: { branchId: { in: branches } } });
  await prisma.branch.deleteMany({ where: { id: { in: branches } } });
  await prisma.address.deleteMany({ where: { id: addressId } });
});

describe('placeOrder delivery guard', () => {
  it('accepts an order inside a zone and at the minimum', async () => {
    const order = await accept(place(pinned));
    expect(order.deliveryFeeCents).toBe(9000);
  });

  it('refuses an address outside every zone', async () => {
    const err = await refusal(place(pinned, { deliveryAddress: { lat: 7.5, lng: 125.35 } }));
    expect(err.fields?.deliveryAddress?.[0]).toMatch(/outside/i);
  });

  it('refuses delivery from a branch with no zones', async () => {
    const err = await refusal(place(zoneless));
    expect(err.fields?.deliveryAddress).toBeDefined();
  });

  it('refuses an order below the zone minimum', async () => {
    const err = await refusal(place(pinned, { lines: [{ productId, qty: 2 }] }));
    expect(err.fields?.lines?.[0]).toMatch(/minimum/i);
  });

  it('requires a map pin on the address when the branch has one', async () => {
    for (const deliveryAddress of [undefined, null, { line: 'no pin' }, { lat: 6.75 }]) {
      const err = await refusal(place(pinned, { deliveryAddress }));
      expect(err.fields?.deliveryAddress?.[0]).toMatch(/pin/i);
    }
  });

  it('accepts an address without a pin when the branch has none', async () => {
    await accept(place(unpinned, { deliveryAddress: { line: 'no pin' } }));
  });

  it('refuses pay at pickup on a delivery, since nobody would collect the money', async () => {
    const err = await refusal(place(unpinned, { paymentMethod: 'pay_at_pickup', deliveryAddress: { line: 'no pin' } }));
    expect(err.fields?.paymentMethod?.[0]).toMatch(/pickup/i);
  });

  it('does not apply any of this to pickup', async () => {
    await accept(place(zoneless, { fulfillment: 'pickup', paymentMethod: 'pay_at_pickup', deliveryAddress: undefined, lines: [{ productId, qty: 1 }] }));
  });
});
