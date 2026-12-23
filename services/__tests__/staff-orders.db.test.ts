// Staff-created orders against a real Postgres (the Neon "test" branch): server-side pricing, stock
// decrement, the confirmed starting status and the delivery-area rules. Everything hangs off a throwaway branch.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/email/send', () => ({ sendEmail: vi.fn().mockResolvedValue(undefined) }));

import { prisma } from '../../lib/db';
import type { SessionUser } from '../../lib/auth/session';
import { HttpError } from '../../lib/http';
import { createStaffOrder, markReady } from '../orders';

const STAMP = Date.now().toString();
const TAG = `ZZ staff-order ${STAMP}`;
const CODE = `SO${STAMP.slice(-6)}`;
const PIN = { lat: 6.75, lng: 125.35 };

let branchId: string;
let addressId: string;
let catId: string;
let productId: string;
let bpId: string;
let zoneId: string;
let customerId: string;
let staff: SessionUser;
const orderIds: string[] = [];

const session = (id: string, userType: SessionUser['userType']): SessionUser => ({ id, email: '', userType, status: 'active', roleId: null, branchId: null, roleScope: null });

const input = (over: Record<string, unknown> = {}) => ({
  idempotencyKey: crypto.randomUUID(), branchId, customerId, channel: 'phone', fulfillment: 'delivery', paymentMethod: 'cod',
  slot: 'ASAP', deliveryAddress: { line: 'Purok 1', lat: PIN.lat + 0.01, lng: PIN.lng }, lines: [{ productId, qty: 2 }], ...over,
});

async function create(over: Record<string, unknown> = {}) {
  const order = await createStaffOrder(staff, input(over));
  orderIds.push(order.id);
  return order;
}

async function stock(): Promise<number> {
  const sum = await prisma.inventoryBatch.aggregate({ where: { branchProductId: bpId }, _sum: { quantity: true } });
  return Number(sum._sum.quantity);
}

async function refused(p: Promise<unknown>): Promise<HttpError> {
  // An order that should have been refused is still tracked, so cleanup can remove it.
  const err = await p.then((o) => { orderIds.push((o as { id: string }).id); return null; }, (e: unknown) => e);
  expect(err).toBeInstanceOf(HttpError);
  return err as HttpError;
}

beforeAll(async () => {
  const cust = await prisma.customer.findFirstOrThrow({ where: { user: { status: 'active' } }, select: { id: true } });
  customerId = cust.id;
  const admin = await prisma.user.findFirstOrThrow({ where: { userType: 'super_admin' }, select: { id: true } });
  staff = session(admin.id, 'super_admin');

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
  const b = await prisma.branch.create({ data: { code: `${CODE}B`, name: `${TAG} branch`, addressId, phone: '09170000000', status: 'active', deliveryEnabled: true, pickupEnabled: true, settings: { create: { key: 'minOrder', value: 0 } } }, select: { id: true } });
  branchId = b.id;
  const c = await prisma.category.create({ data: { name: `${TAG} cat`, slug: `zz-so-${STAMP}`, sortOrder: 9000, color: '#e10600' }, select: { id: true } });
  catId = c.id;
  const p = await prisma.product.create({
    data: {
      sku: `${CODE}P`, name: `${TAG} prod`, posName: `${TAG} prod`, unit: 'piece', soldByWeight: false, storage: 'fresh',
      specialDiscountEligible: false, isActive: true,
      productCategories: { create: { categoryId: catId } },
      branchProducts: { create: [{ branchId, priceCents: 10000, isAvailable: true, reorderPoint: 0 }] },
    },
    select: { id: true, branchProducts: { select: { id: true } } },
  });
  productId = p.id;
  bpId = p.branchProducts[0].id;
  const zone = await prisma.deliveryZone.create({ data: { branchId, name: `${TAG} zone`, fromKm: 0, radiusKm: 5, feeModel: 'flat', flatFeeCents: 9000, minOrderCents: 15000, etaMins: 45, isActive: true }, select: { id: true } });
  zoneId = zone.id;
  await prisma.inventoryBatch.create({ data: { branchProductId: bpId, initialQuantity: 100, quantity: 100, expiryDate: new Date('2099-01-01T00:00:00Z'), receivedAt: new Date() } });
});

afterAll(async () => {
  // An undefined id would drop its filter and empty the whole table.
  if (!branchId || !bpId || !productId || !catId || !addressId) return prisma.$disconnect();
  await prisma.notification.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.emailLog.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.auditLog.deleteMany({ where: { entity: 'order', entityId: { in: orderIds } } });
  await prisma.inventoryMovement.deleteMany({ where: { branchProductId: bpId } });
  await prisma.orderItem.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.orderEvent.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
  await prisma.inventoryBatch.deleteMany({ where: { branchProductId: bpId } });
  await prisma.branchProduct.deleteMany({ where: { productId } });
  await prisma.productCategory.deleteMany({ where: { productId } });
  await prisma.product.deleteMany({ where: { id: productId } });
  await prisma.category.deleteMany({ where: { id: catId } });
  await prisma.deliveryZone.deleteMany({ where: { branchId } });
  await prisma.setting.deleteMany({ where: { branchId: branchId } });
  await prisma.branch.deleteMany({ where: { id: branchId } });
  await prisma.address.deleteMany({ where: { id: addressId } });
  await prisma.$disconnect();
});

describe('createStaffOrder', () => {
  it('prices on the server, takes stock and starts confirmed, ready to be prepared', async () => {
    const before = await stock();
    const order = await create();
    expect(order).toMatchObject({
      status: 'confirmed', channel: 'phone', fulfillment: 'delivery', customerId, paymentStatus: 'unpaid',
      subtotalCents: 20000, deliveryFeeCents: 9000, totalCents: 29000, amountDueCents: 29000, deliveryZoneId: zoneId,
    });
    expect(order.confirmedAt).not.toBeNull();
    expect(order.orderEvents.map((e) => e.toStatus)).toEqual(['confirmed']);
    expect(order.orderEvents[0].userId).toBe(staff.id);
    expect(await stock()).toBe(before - 2);
    expect(await prisma.auditLog.count({ where: { entity: 'order', entityId: order.id, action: 'create' } })).toBe(1);
    expect((await markReady(staff, order.id)).status).toBe('ready');
  });

  it('creates a pickup order without a fee or a stored address', async () => {
    const order = await create({ fulfillment: 'pickup', paymentMethod: 'pay_at_pickup', channel: 'walk_in' });
    expect(order).toMatchObject({ status: 'confirmed', channel: 'walk_in', deliveryFeeCents: 0, totalCents: 20000, deliveryZoneId: null, deliveryAddress: null });
  });

  it('returns the same order for a repeated key and takes stock once', async () => {
    const key = crypto.randomUUID();
    const first = await create({ idempotencyKey: key });
    const before = await stock();
    const again = await createStaffOrder(staff, input({ idempotencyKey: key }));
    expect(again.id).toBe(first.id);
    expect(await stock()).toBe(before);
    expect(await prisma.auditLog.count({ where: { entity: 'order', entityId: first.id, action: 'create' } })).toBe(1);
  });

  it.each([
    ['no map pin', { deliveryAddress: { line: 'Purok 1' } }, 'deliveryAddress'],
    ['outside the area', { deliveryAddress: { line: 'Far', lat: PIN.lat + 0.5, lng: PIN.lng } }, 'deliveryAddress'],
    ['below the minimum', { lines: 'one' }, 'lines'],
    ['an unknown customer', { customerId: '00000000-0000-4000-8000-0000000000aa' }, 'customerId'],
    ['a price from the client', { totalCents: 1 }, 'order'],
    ['pay at pickup on a delivery', { paymentMethod: 'pay_at_pickup' }, 'paymentMethod'],
  ])('refuses %s and leaves stock alone', async (_name, over, field) => {
    const before = await stock();
    const patch = (over as { lines?: unknown }).lines === 'one' ? { lines: [{ productId, qty: 1 }] } : over;
    const err = await refused(createStaffOrder(staff, input(patch)));
    expect(err.status).toBe(400);
    expect(Object.keys(err.fields ?? {})).toEqual([field]);
    expect(await stock()).toBe(before);
  });

  it('refuses someone without orders:create', async () => {
    const err = await refused(createStaffOrder(session(staff.id, 'customer'), input()));
    expect(err.status).toBe(403);
  });
});
