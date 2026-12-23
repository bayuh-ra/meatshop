// What placing an order refuses, and how weighed lines are billed, against a real Postgres (the Neon "test"
// branch). Everything hangs off a throwaway branch and two throwaway customers.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/email/send', () => ({ sendEmail: vi.fn().mockResolvedValue(undefined) }));

import { prisma } from '../../lib/db';
import type { SessionUser } from '../../lib/auth/session';
import { HttpError } from '../../lib/http';
import { buildOrderInput, checkoutProblems } from '../../lib/checkout';
import { listSlots } from '../../lib/orders/slots';
import { quoteSchema } from '../../schema/quote';
import { createAddress } from '../addresses';
import { getCheckoutOptions } from '../checkout';
import { cancelOrder, cancelOwnOrder, confirmOrder, createStaffOrder, getMyOrder, listMyOrders, markReady, placeOrder } from '../orders';
import { quoteOrder } from '../quote';

const STAMP = Date.now().toString();
const TAG = `ZZ orders ${STAMP}`;
const CODE = `OR${STAMP.slice(-6)}`;

type Name = 'piece' | 'meat' | 'nochoice' | 'inactive' | 'hidden' | 'free' | 'off';
const ids = {} as Record<Name, string>;
let meatBpId: string;
let branchId: string;
let catId: string;
let hiddenCatId: string;
let pieceCutId: string; // per_piece 15.00, offered for `piece`
let meatCutId: string; // per_kg 20.00, offered for `meat`
let staff: SessionUser;
type Who = { user: SessionUser; customerId: string };
let ana: Who;
let ben: Who;
const userIds: string[] = [];

const session = (id: string, userType: SessionUser['userType']): SessionUser => ({ id, email: '', userType, status: 'active', roleId: null, branchId: null, roleScope: null });

type Line = { productId: string; qty: number; weightKg?: number; cutId?: string };
const input = (lines: Line[], over: Record<string, unknown> = {}) => ({
  idempotencyKey: crypto.randomUUID(), branchId, fulfillment: 'pickup', paymentMethod: 'pay_at_pickup', slot: 'ASAP', lines, ...over,
});
// `addressId` is Ana's saved address, made in beforeAll.
const delivery = { fulfillment: 'delivery', paymentMethod: 'cod', addressId: '' };

const setSetting = async (key: string, value: number | boolean | string) => {
  await prisma.setting.deleteMany({ where: { branchId, key } });
  await prisma.setting.create({ data: { key, branchId, value } });
};

async function refused(p: Promise<unknown>, field: string): Promise<HttpError> {
  const err = await p.then(() => null, (e: unknown) => e);
  expect(err).toBeInstanceOf(HttpError);
  expect((err as HttpError).status).toBe(400);
  expect(Object.keys((err as HttpError).fields ?? {})).toEqual([field]);
  return err as HttpError;
}

const orderCount = () => prisma.order.count({ where: { branchId } });
async function meatGrams(): Promise<number> {
  const sum = await prisma.inventoryBatch.aggregate({ where: { branchProductId: meatBpId }, _sum: { quantity: true } });
  return Number(sum._sum.quantity);
}

async function product(name: Name, o: { price?: number; weighed?: boolean; choices?: number[]; isActive?: boolean; isAvailable?: boolean; categoryId?: string } = {}) {
  const p = await prisma.product.create({
    data: {
      sku: `${CODE}-${name}`, name: `${TAG} ${name}`, posName: `${TAG} ${name}`, unit: o.weighed ? 'kg' : 'piece', soldByWeight: !!o.weighed,
      weightChoicesG: o.choices ?? [], storage: 'fresh', specialDiscountEligible: false, isActive: o.isActive ?? true,
      productCategories: { create: { categoryId: o.categoryId ?? catId } },
      branchProducts: { create: [{ branchId, priceCents: o.price ?? 10000, isAvailable: o.isAvailable ?? true, reorderPoint: 0 }] },
    },
    select: { id: true, branchProducts: { select: { id: true } } },
  });
  ids[name] = p.id;
  const bp = p.branchProducts[0].id;
  if (name === 'meat') meatBpId = bp;
  await prisma.inventoryBatch.create({ data: { branchProductId: bp, initialQuantity: 100000, quantity: 100000, expiryDate: new Date('2099-01-01T00:00:00Z'), receivedAt: new Date() } });
}

async function makeCustomer(label: string): Promise<Who> {
  const user = await prisma.user.create({ data: { email: `zz-or-${STAMP}-${label}@test.local`, name: `ZZ ${label}`, emailVerified: true, userType: 'customer', status: 'active' }, select: { id: true } });
  userIds.push(user.id);
  const customer = await prisma.customer.create({ data: { userId: user.id, firstName: 'ZZ', lastName: label, mobile: '09171234567' }, select: { id: true } });
  return { user: session(user.id, 'customer'), customerId: customer.id };
}

beforeAll(async () => {
  const admin = await prisma.user.findFirstOrThrow({ where: { userType: 'super_admin' }, select: { id: true } });
  staff = session(admin.id, 'super_admin');
  ana = await makeCustomer('ana');
  ben = await makeCustomer('ben');
  const barangay = await prisma.psgcBarangay.findFirstOrThrow({ where: { city: { name: { contains: 'Digos' } } }, select: { code: true } });
  delivery.addressId = (await createAddress(ana.user, { label: 'Home', barangayCode: barangay.code, postalCode: '8002', streetAddress: `${TAG} Rizal Ave`, landmark: undefined, pin: { lat: 6.75, lng: 125.35 } })).id;
  branchId = (await prisma.branch.create({ data: { code: `${CODE}B`, name: `${TAG} branch`, phone: '09170000000', status: 'active', deliveryEnabled: true, pickupEnabled: true }, select: { id: true } })).id;
  const cat = (suffix: string, isActive: boolean) =>
    prisma.category.create({ data: { name: `${TAG} ${suffix}`, slug: `zz-or-${suffix}-${STAMP}`, sortOrder: 9000, color: '#e10600', isActive }, select: { id: true } });
  catId = (await cat('cat', true)).id;
  hiddenCatId = (await cat('hidden', false)).id;

  await product('piece');
  await product('meat', { price: 40000, weighed: true, choices: [500, 1000] });
  await product('nochoice', { price: 40000, weighed: true });
  await product('inactive', { isActive: false });
  await product('hidden', { categoryId: hiddenCatId });
  await product('free', { price: 0 });
  await product('off', { isAvailable: false });

  const cut = async (name: string, feeType: 'per_piece' | 'per_kg', feeCents: number, productId: string) => {
    const { id } = await prisma.cutOption.create({ data: { name: `${TAG} ${name}`, feeType, feeCents, prepMins: 5 }, select: { id: true } });
    await prisma.productCutOption.create({ data: { productId, cutOptionId: id } });
    return id;
  };
  pieceCutId = await cut('slice', 'per_piece', 1500, ids.piece);
  meatCutId = await cut('cubes', 'per_kg', 2000, ids.meat);
  await prisma.deliveryZone.create({ data: { branchId, name: `${TAG} zone`, fromKm: 0, radiusKm: 5, feeModel: 'flat', flatFeeCents: 9000, minOrderCents: 0, etaMins: 45, isActive: true } });
});

// Every test starts from an open branch with no shop minimum and the default limits.
beforeEach(async () => {
  await prisma.setting.deleteMany({ where: { branchId } });
  await setSetting('minOrder', 0);
  // Every order here is ASAP in the same hour; slot capacity has its own tests (slots.db.test.ts).
  await setSetting('slotCapacity', 0);
  await setSetting('codLimit', 100000);
  await setSetting('maxItems', 60);
  await setSetting('deliveryPaused', false);
  await setSetting('pay_cod', true);
  await setSetting('pay_pay_at_pickup', true);
  await prisma.branch.update({ where: { id: branchId }, data: { status: 'active', deliveryEnabled: true, pickupEnabled: true } });
  await prisma.deliveryZone.updateMany({ where: { branchId }, data: { minOrderCents: 0 } });
});

afterAll(async () => {
  // An undefined id would drop its filter and empty the whole table.
  if (!branchId) return prisma.$disconnect();
  const orderIds = (await prisma.order.findMany({ where: { branchId }, select: { id: true } })).map((o) => o.id);
  const productIds = Object.values(ids);
  await prisma.notification.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.emailLog.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.auditLog.deleteMany({ where: { entity: 'order', entityId: { in: orderIds } } });
  await prisma.inventoryMovement.deleteMany({ where: { branchProduct: { branchId } } });
  await prisma.orderItem.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.orderEvent.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
  await prisma.rider.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.inventoryBatch.deleteMany({ where: { branchProduct: { branchId } } });
  await prisma.branchProduct.deleteMany({ where: { branchId } });
  await prisma.productCategory.deleteMany({ where: { productId: { in: productIds } } });
  await prisma.productCutOption.deleteMany({ where: { productId: { in: productIds } } });
  await prisma.product.deleteMany({ where: { id: { in: productIds } } });
  await prisma.cutOption.deleteMany({ where: { id: { in: [pieceCutId, meatCutId] } } });
  await prisma.category.deleteMany({ where: { id: { in: [catId, hiddenCatId] } } });
  await prisma.deliveryZone.deleteMany({ where: { branchId } });
  await prisma.setting.deleteMany({ where: { branchId } });
  await prisma.branch.deleteMany({ where: { id: branchId } });
  await prisma.address.deleteMany({ where: { customer: { userId: { in: userIds } } } });
  await prisma.customer.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect();
});

describe('weighed lines with a quantity', () => {
  it('bills, stores and deducts every pack, matches the quote, and restocks it all on cancel', async () => {
    const lines = [{ productId: ids.meat, qty: 3, weightKg: 0.5, cutId: meatCutId }];
    const quoted = await quoteOrder(null, quoteSchema.parse({ branchId, fulfillment: 'pickup', lines }));
    const before = await meatGrams();
    const order = await placeOrder(ana.user, input(lines));

    // 400.00/kg x 1.5 kg, plus 20.00/kg of cutting.
    expect(order).toMatchObject({ subtotalCents: 60000, cutFeesCents: 3000, totalCents: 63000 });
    expect(order.orderItems[0]).toMatchObject({ quantity: 3, estWeightG: 1500, lineSubtotalCents: 60000, cutFeeCents: 3000 });
    expect(quoted).toMatchObject({ subtotalCents: 60000, cutFeesCents: 3000, totalCents: 63000 });
    expect(quoted.lines[0].estWeightG).toBe(1500);
    expect(await meatGrams()).toBe(before - 1500);

    await cancelOrder(staff, order.id);
    expect(await meatGrams()).toBe(before);
  });
});

describe('placeOrder refuses', () => {
  async function leavesNothing(p: () => Promise<unknown>, field: string) {
    const [orders, grams] = [await orderCount(), await meatGrams()];
    const err = await refused(p(), field);
    expect(await orderCount()).toBe(orders);
    expect(await meatGrams()).toBe(grams);
    return err;
  }

  it.each(['inactive', 'hidden', 'free', 'off'] as const)('a %s product', async (name) => {
    await leavesNothing(() => placeOrder(ana.user, input([{ productId: ids.piece, qty: 1 }, { productId: ids[name], qty: 1 }])), 'product');
  });

  it('a cut the product does not offer', async () => {
    await leavesNothing(() => placeOrder(ana.user, input([{ productId: ids.meat, qty: 1, weightKg: 0.5, cutId: pieceCutId }])), 'cut');
  });

  it.each([
    ['a weight that is not a choice', 'meat', 0.75],
    ['a weight a fraction of a gram off a choice', 'meat', 0.5004],
    ['a weighed product without a weight', 'meat', undefined],
    ['a weighed product that has no weight choices', 'nochoice', 0.5],
  ] as const)('%s', async (_case, name, weightKg) => {
    await leavesNothing(() => placeOrder(ana.user, input([{ productId: ids[name], qty: 1, weightKg }])), 'weight');
  });

  it('cash on delivery over the limit, but not paying at pickup', async () => {
    await setSetting('codLimit', 289);
    const lines = [{ productId: ids.piece, qty: 2 }];
    // 200.00 + 90.00 delivery = 290.00
    await leavesNothing(() => placeOrder(ana.user, input(lines, delivery)), 'paymentMethod');
    expect((await placeOrder(ana.user, input(lines))).totalCents).toBe(20000);
    await setSetting('codLimit', 290);
    expect((await placeOrder(ana.user, input(lines, delivery))).totalCents).toBe(29000);
  });

  it.each([['pickup', {}], ['delivery', delivery]] as const)('a %s order under the shop minimum, not counting cut fees', async (_case, over) => {
    await setSetting('minOrder', 210);
    // 200.00 of goods and 30.00 of cutting.
    await leavesNothing(() => placeOrder(ana.user, input([{ productId: ids.piece, qty: 2, cutId: pieceCutId }], over)), 'lines');
    await setSetting('minOrder', 200);
    expect((await placeOrder(ana.user, input([{ productId: ids.piece, qty: 2 }], over))).subtotalCents).toBe(20000);
  });

  it('a delivery under whichever minimum is higher, the shop or the zone', async () => {
    const lines = [{ productId: ids.piece, qty: 2 }];
    await setSetting('minOrder', 100);
    await prisma.deliveryZone.updateMany({ where: { branchId }, data: { minOrderCents: 30000 } });
    await leavesNothing(() => placeOrder(ana.user, input(lines, delivery)), 'lines');
    // The zone minimum does not apply to pickup.
    expect((await placeOrder(ana.user, input(lines))).subtotalCents).toBe(20000);
    await setSetting('minOrder', 400);
    const err = await leavesNothing(() => placeOrder(ana.user, input([{ productId: ids.piece, qty: 3 }], delivery)), 'lines');
    expect(err.message).toContain('400.00');
  });

  // Pay at pickup is how a pickup is paid: COD here would get round the shop turning it off.
  it('cash on delivery on a pickup order, for a customer and for staff', async () => {
    await setSetting('pay_pay_at_pickup', false);
    const body = input([{ productId: ids.piece, qty: 1 }], { paymentMethod: 'cod' });
    await leavesNothing(() => placeOrder(ana.user, body), 'paymentMethod');
    await leavesNothing(() => createStaffOrder(staff, { ...body, customerId: ana.customerId, channel: 'walk_in' }), 'paymentMethod');
  });

  it('more items than the limit', async () => {
    await setSetting('maxItems', 3);
    await leavesNothing(() => placeOrder(ana.user, input([{ productId: ids.piece, qty: 2 }, { productId: ids.meat, qty: 2, weightKg: 0.5 }])), 'lines');
    expect((await placeOrder(ana.user, input([{ productId: ids.piece, qty: 3 }]))).subtotalCents).toBe(30000);
  });

  const branchIs = (data: { status?: 'paused'; deliveryEnabled?: boolean; pickupEnabled?: boolean }) => () => prisma.branch.update({ where: { id: branchId }, data });
  it.each([
    ['a branch that is not active', branchIs({ status: 'paused' }), {}, 'branchId'],
    ['delivery from a branch that does not deliver', branchIs({ deliveryEnabled: false }), delivery, 'fulfillment'],
    ['pickup from a branch without pickup', branchIs({ pickupEnabled: false }), {}, 'fulfillment'],
    ['delivery while it is paused', () => setSetting('deliveryPaused', true), delivery, 'fulfillment'],
    ['cash on delivery when it is turned off', () => setSetting('pay_cod', false), delivery, 'paymentMethod'],
    ['pay at pickup when it is turned off', () => setSetting('pay_pay_at_pickup', false), {}, 'paymentMethod'],
  ] as const)('%s', async (_case, close, over, field) => {
    await close();
    await leavesNothing(() => placeOrder(ana.user, input([{ productId: ids.piece, qty: 1 }], over)), field);
  });
});

describe('a repeated idempotency key', () => {
  it('returns the order to its own customer even when it would no longer be accepted', async () => {
    const body = input([{ productId: ids.meat, qty: 1, weightKg: 0.5 }]);
    const first = await placeOrder(ana.user, body);
    await prisma.branch.update({ where: { id: branchId }, data: { status: 'paused' } });
    const grams = await meatGrams();
    expect((await placeOrder(ana.user, body)).id).toBe(first.id);
    expect(await meatGrams()).toBe(grams);
  });

  it('is refused for another customer', async () => {
    const body = input([{ productId: ids.piece, qty: 1 }]);
    await placeOrder(ana.user, body);
    const orders = await orderCount();
    await refused(placeOrder(ben.user, body), 'idempotencyKey');
    await refused(createStaffOrder(staff, { ...body, customerId: ben.customerId, channel: 'phone' }), 'idempotencyKey');
    expect(await orderCount()).toBe(orders);
  });
});

describe('customer checkout', () => {
  it('needs a saved address for delivery', async () => {
    const orders = await orderCount();
    const body = input([{ productId: ids.piece, qty: 1 }], { ...delivery, addressId: undefined, deliveryAddress: { line: 'Purok 1', lat: 6.75, lng: 125.35 } });
    await refused(placeOrder(ana.user, body), 'addressId');
    expect(await orderCount()).toBe(orders);
  });

  it.each([
    ['cash on delivery is off', () => setSetting('pay_cod', false), ['pickup']],
    ['pay at pickup is off', () => setSetting('pay_pay_at_pickup', false), ['delivery']],
    ['delivery is paused', () => setSetting('deliveryPaused', true), ['pickup']],
    ['the branch has no pickup', () => prisma.branch.update({ where: { id: branchId }, data: { pickupEnabled: false } }), ['delivery']],
  ] as const)('offers only what the server would take when %s', async (_case, close, left) => {
    await close();
    expect((await getCheckoutOptions(branchId)).choices.map((c) => c.fulfillment)).toEqual(left);
  });

  it('sends the limits the quote does not check', async () => {
    await setSetting('codLimit', 1234.5);
    await setSetting('maxItems', 7);
    expect(await getCheckoutOptions(branchId)).toMatchObject({ branch: { id: branchId, name: `${TAG} branch` }, codLimitCents: 123450, maxItems: 7 });
  });

  /** What the checkout page does: options, quote, slots, then the input it builds from them. */
  async function checkout(fulfillment: 'delivery' | 'pickup', type: 'asap' | 'scheduled') {
    const lines = [{ productId: ids.meat, qty: 2, weightKg: 0.5, cutId: meatCutId }];
    const options = await getCheckoutOptions(branchId);
    const choice = options.choices.find((c) => c.fulfillment === fulfillment)!;
    const addressId = fulfillment === 'delivery' ? delivery.addressId : undefined;
    const quote = await quoteOrder(null, quoteSchema.parse({ branchId, fulfillment, lines, deliveryAddress: addressId ? { lat: 6.75, lng: 125.35 } : null }));
    const slots = await listSlots(branchId, fulfillment, new Date());
    const slot = slots.find((s) => s.type === type)!;
    expect(checkoutProblems({ choice, itemCount: 2, maxItems: options.maxItems, codLimitCents: options.codLimitCents, addressId, quote, slots, slot, acceptedTerms: true })).toEqual([]);
    const body = { ...buildOrderInput({ branchId, choice, slot, addressId, riderNote: 'Ring twice', lines }), idempotencyKey: crypto.randomUUID() };
    return { quote, slot, order: await placeOrder(ana.user, body) };
  }

  it('places a delivery order with the saved address, at the quoted total', async () => {
    const { quote, order } = await checkout('delivery', 'asap');
    expect(order).toMatchObject({ status: 'placed', paymentMethod: 'cod', totalCents: quote.totalCents, deliveryFeeCents: 9000, slot: 'ASAP' });
    expect(order.deliveryAddress).toMatchObject({ streetAddress: `${TAG} Rizal Ave`, landmark: 'Ring twice', lat: 6.75, lng: 125.35 });
  });

  it('places a pickup order for a scheduled time', async () => {
    await prisma.branchHours.createMany({ data: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ branchId, weekday, openMinute: 0, closeMinute: 1440, isClosed: false })) });
    try {
      const { slot, order } = await checkout('pickup', 'scheduled');
      expect(order).toMatchObject({ paymentMethod: 'pay_at_pickup', slot: slot.label, deliveryAddress: null });
      expect(order.slotStart?.toISOString()).toBe(slot.slotStart);
    } finally {
      await prisma.branchHours.deleteMany({ where: { branchId } });
    }
  });
});

describe('createStaffOrder', () => {
  const staffInput = (lines: Line[], over: Record<string, unknown> = {}) => input(lines, { customerId: ana.customerId, channel: 'phone', ...over });

  it('may go under the shop minimum and over the cash on delivery limit', async () => {
    await setSetting('minOrder', 1000);
    await setSetting('codLimit', 1);
    const order = await createStaffOrder(staff, staffInput([{ productId: ids.piece, qty: 1 }], delivery));
    expect(order).toMatchObject({ status: 'confirmed', totalCents: 19000 });
  });

  it('still refuses what cannot be sold', async () => {
    await refused(createStaffOrder(staff, staffInput([{ productId: ids.meat, qty: 1, weightKg: 0.75 }])), 'weight');
    await refused(createStaffOrder(staff, staffInput([{ productId: ids.inactive, qty: 1 }])), 'product');
    await setSetting('maxItems', 1);
    await refused(createStaffOrder(staff, staffInput([{ productId: ids.piece, qty: 2 }])), 'lines');
  });
});

describe('what a customer is sent about an order', () => {
  it('has the PIN, cancel reason, timeline and rider first name, and nothing about staff', async () => {
    const riderUser = await prisma.user.create({ data: { email: `zz-or-${STAMP}-rider@test.local`, name: 'Rico Ridersurname', emailVerified: true, userType: 'branch_staff', status: 'active', branchId }, select: { id: true } });
    userIds.push(riderUser.id);
    const rider = await prisma.rider.create({ data: { userId: riderUser.id, vehicle: 'motorcycle', plateNo: 'ZZPLATE1', phone: '09998887777', status: 'online' }, select: { id: true } });
    const placed = await placeOrder(ana.user, input([{ productId: ids.piece, qty: 1 }], delivery));
    await confirmOrder(staff, placed.id);
    await prisma.order.update({ where: { id: placed.id }, data: { riderId: rider.id } });
    await prisma.orderEvent.create({ data: { orderId: placed.id, type: 'rider', userId: staff.id, note: 'Rider assigned: Rico Ridersurname (ZZPLATE1)' } });

    const sent = async () => JSON.parse(JSON.stringify(await getMyOrder(ana.user, placed.id)));
    const view = await sent();
    for (const key of ['riderId', 'rider', 'codRemittanceId', 'idempotencyKey', 'customerId']) expect(view).not.toHaveProperty(key);
    expect(view.orderEvents.map((e: object) => Object.keys(e).sort())).toEqual([['createdAt', 'toStatus'], ['createdAt', 'toStatus']]);
    expect(view.orderEvents.map((e: { toStatus: string }) => e.toStatus)).toEqual(['placed', 'confirmed']);
    expect(view).toMatchObject({ number: placed.number, pickupPin: placed.pickupPin, cancelReason: null, riderFirstName: 'Rico', canCancel: true });
    expect(view.deliveryAddress).toEqual({ label: 'Home', line: expect.stringContaining(`${TAG} Rizal Ave`), landmark: null });
    for (const secret of ['Ridersurname', 'ZZPLATE1', '09998887777', staff.id]) expect(JSON.stringify(view)).not.toContain(secret);

    const listed = (await listMyOrders(ana.user)).find((o) => o.id === placed.id);
    expect(JSON.parse(JSON.stringify(listed))).toEqual(view);

    await cancelOrder(staff, placed.id, 'Out of stock');
    expect(await sent()).toMatchObject({ status: 'cancelled', cancelReason: 'Cancelled by the store', riderFirstName: null, canCancel: false });
  });

  // What staff type when cancelling is for staff. Who cancelled is read from the event, not from the words.
  it('shows the customer their own cancel reason, and never what staff typed', async () => {
    const place = () => placeOrder(ana.user, input([{ productId: ids.piece, qty: 1 }]));
    const [own, byStaff, silent] = [await place(), await place(), await place()];
    await cancelOwnOrder(ana.user, own.id, 'Changed my mind');
    await cancelOrder(staff, byStaff.id, 'Cancelled by customer: rude on the phone, do not serve');
    await cancelOrder(staff, silent.id);

    const listed = await listMyOrders(ana.user);
    for (const [order, reason] of [[own, 'Cancelled by customer: Changed my mind'], [byStaff, 'Cancelled by the store'], [silent, 'Cancelled by the store']] as const) {
      expect((await getMyOrder(ana.user, order.id)).cancelReason).toBe(reason);
      expect(listed.find((o) => o.id === order.id)?.cancelReason).toBe(reason);
    }
    expect(JSON.stringify(listed)).not.toContain('rude on the phone');
  });
});

describe('a customer cancelling their own order', () => {
  const statusOf = async (id: string) => (await prisma.order.findUniqueOrThrow({ where: { id }, select: { status: true } })).status;
  const place = () => placeOrder(ana.user, input([{ productId: ids.meat, qty: 2, weightKg: 0.5 }]));

  async function refusedCancel(who: Who, id: string, status: number) {
    const [grams, before] = [await meatGrams(), await statusOf(id)];
    const err = await cancelOwnOrder(who.user, id).then(() => null, (e: unknown) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect((err as HttpError).status).toBe(status);
    expect(await statusOf(id)).toBe(before);
    expect(await meatGrams()).toBe(grams);
  }

  it('is a 404 for another customer, or for an id that is no order', async () => {
    const order = await place();
    await refusedCancel(ben, order.id, 404);
    for (const id of [crypto.randomUUID(), 'not-an-id']) {
      await expect(cancelOwnOrder(ana.user, id)).rejects.toMatchObject({ status: 404 });
      await expect(getMyOrder(ana.user, id)).rejects.toMatchObject({ status: 404 });
    }
  });

  it('restocks once, records who and why, and cannot be repeated', async () => {
    const before = await meatGrams();
    const order = await place();
    await confirmOrder(staff, order.id);
    const results = await Promise.allSettled([cancelOwnOrder(ana.user, order.id, 'Changed my mind'), cancelOwnOrder(ana.user, order.id)]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(await statusOf(order.id)).toBe('cancelled');
    expect(await meatGrams()).toBe(before);
    await refusedCancel(ana, order.id, 400);
    const audit = await prisma.auditLog.findMany({ where: { entity: 'order', entityId: order.id } });
    expect(audit.filter((a) => a.action === 'status_cancelled').map((a) => a.userId)).toEqual([ana.user.id]);
    expect((await getMyOrder(ana.user, order.id)).cancelReason).toMatch(/^Cancelled by customer/);
  });

  it('stops after the cancel window, which is Confirmed unless the shop says otherwise', async () => {
    const order = await place();
    await confirmOrder(staff, order.id);
    await setSetting('cancelWindowStatus', 'Placed');
    expect((await getMyOrder(ana.user, order.id)).canCancel).toBe(false);
    await refusedCancel(ana, order.id, 400);
    await prisma.setting.deleteMany({ where: { branchId, key: 'cancelWindowStatus' } });
    await markReady(staff, order.id);
    expect((await getMyOrder(ana.user, order.id)).canCancel).toBe(false);
    await refusedCancel(ana, order.id, 400);
  });
});
