// A customer's address book and the snapshot an order keeps of it, against a real Postgres (the Neon "test" branch).
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/email/send', () => ({ sendEmail: vi.fn().mockResolvedValue(undefined) }));

import { prisma } from '../../lib/db';
import type { SessionUser } from '../../lib/auth/session';
import { customerAddressSchema, type CustomerAddressInput } from '../../schema/customer-address';
import { createAddress, deleteAddress, listAddresses, setDefaultAddress, updateAddress } from '../addresses';
import { placeOrder } from '../orders';

const STAMP = Date.now().toString();
const TAG = `ZZ addresses ${STAMP}`;
const CODE = `AD${STAMP.slice(-6)}`;
const PIN = { lat: 6.75, lng: 125.35 };

const session = (id: string): SessionUser => ({ id, email: '', userType: 'customer', status: 'active', roleId: null, branchId: null, roleScope: null });
const users: string[] = [];
const customerIds: string[] = [];
let owner: SessionUser;
let other: SessionUser;
let barangay: { code: string; name: string; city: { code: string; name: string; province: { code: string; name: string } | null; region: { code: string; name: string } } };
let input: CustomerAddressInput;
let branchId: string;
let branchAddressId: string;
let productId: string;
const branchIds: string[] = [];
const branchAddressIds: string[] = [];
const catIds: string[] = [];
const productIds: string[] = [];

async function customer(suffix: string): Promise<SessionUser> {
  const user = await prisma.user.create({
    data: { name: `${TAG} ${suffix}`, email: `zz-ad-${suffix}-${STAMP}@example.test`, username: `zzad${suffix}${STAMP.slice(-8)}`, userType: 'customer', status: 'active', emailVerified: true },
    select: { id: true },
  });
  users.push(user.id);
  const row = await prisma.customer.create({ data: { userId: user.id, firstName: 'ZZ', lastName: suffix, mobile: '09170000000' }, select: { id: true } });
  customerIds.push(row.id);
  return session(user.id);
}

const order = (over: Record<string, unknown>) => ({
  idempotencyKey: crypto.randomUUID(), branchId, fulfillment: 'delivery', paymentMethod: 'cod', slot: 'ASAP', lines: [{ productId, qty: 1 }], ...over,
});

beforeAll(async () => {
  barangay = await prisma.psgcBarangay.findFirstOrThrow({
    where: { city: { name: { contains: 'Digos' } } },
    select: { code: true, name: true, city: { select: { code: true, name: true, province: { select: { code: true, name: true } }, region: { select: { code: true, name: true } } } } },
  });
  input = { label: 'Home', barangayCode: barangay.code, postalCode: '8002', streetAddress: `${TAG} Rizal Ave`, landmark: 'Blue gate', pin: { lat: PIN.lat + 0.01, lng: PIN.lng } };
  owner = await customer('owner');
  other = await customer('other');

  const { city } = barangay;
  const branch = await prisma.branch.create({
    data: {
      code: `${CODE}B`, name: `${TAG} branch`, phone: '09170000000', status: 'active', deliveryEnabled: true, pickupEnabled: true,
      settings: { create: { key: 'minOrder', value: 0 } },
      address: {
        create: {
          regionCode: city.region.code, regionName: city.region.name, provinceCode: city.province?.code, provinceName: city.province?.name,
          cityCode: city.code, cityName: city.name, barangayCode: barangay.code, barangayName: barangay.name,
          postalCode: '8002', streetAddress: TAG, latitude: PIN.lat, longitude: PIN.lng, isDefault: false,
        },
      },
    },
    select: { id: true, addressId: true },
  });
  branchId = branch.id;
  branchAddressId = branch.addressId!;
  branchIds.push(branchId);
  branchAddressIds.push(branchAddressId);
  const catId = (await prisma.category.create({ data: { name: `${TAG} cat`, slug: `zz-ad-${STAMP}`, sortOrder: 9000, color: '#e10600' }, select: { id: true } })).id;
  catIds.push(catId);
  const product = await prisma.product.create({
    data: {
      sku: `${CODE}P`, name: `${TAG} prod`, posName: `${TAG} prod`, unit: 'piece', soldByWeight: false, storage: 'fresh', specialDiscountEligible: false, isActive: true,
      productCategories: { create: { categoryId: catId } },
      branchProducts: { create: [{ branchId, priceCents: 10000, isAvailable: true, reorderPoint: 0 }] },
    },
    select: { id: true, branchProducts: { select: { id: true } } },
  });
  productId = product.id;
  productIds.push(productId);
  await prisma.inventoryBatch.create({ data: { branchProductId: product.branchProducts[0].id, initialQuantity: 50, quantity: 50, expiryDate: new Date('2099-01-01T00:00:00Z'), receivedAt: new Date() } });
  await prisma.deliveryZone.create({ data: { branchId, name: `${TAG} zone`, fromKm: 0, radiusKm: 5, feeModel: 'flat', flatFeeCents: 9000, minOrderCents: 0, etaMins: 45, isActive: true } });
});

// Every delete is limited to ids this run created. `{ in: [] }` matches nothing, whereas an id left
// undefined by a failed setup would drop the filter and empty the whole table.
afterAll(async () => {
  const branch = { in: branchIds };
  await prisma.orderEvent.deleteMany({ where: { order: { branchId: branch } } });
  await prisma.orderItem.deleteMany({ where: { order: { branchId: branch } } });
  await prisma.order.deleteMany({ where: { branchId: branch } });
  await prisma.inventoryMovement.deleteMany({ where: { branchProduct: { branchId: branch } } });
  await prisma.inventoryBatch.deleteMany({ where: { branchProduct: { branchId: branch } } });
  await prisma.branchProduct.deleteMany({ where: { branchId: branch } });
  await prisma.productCategory.deleteMany({ where: { productId: { in: productIds } } });
  await prisma.product.deleteMany({ where: { id: { in: productIds } } });
  await prisma.category.deleteMany({ where: { id: { in: catIds } } });
  await prisma.deliveryZone.deleteMany({ where: { branchId: branch } });
  await prisma.setting.deleteMany({ where: { branchId: branch } });
  await prisma.branch.deleteMany({ where: { id: branch } });
  await prisma.address.deleteMany({ where: { OR: [{ id: { in: branchAddressIds } }, { customerId: { in: customerIds } }] } });
  await prisma.customer.deleteMany({ where: { id: { in: customerIds } } });
  // Placing an order notifies the customer.
  await prisma.notification.deleteMany({ where: { userId: { in: users } } });
  await prisma.user.deleteMany({ where: { id: { in: users } } });
  await prisma.$disconnect();
});

describe('customerAddressSchema', () => {
  it.each(['barangayCode', 'postalCode', 'streetAddress', 'pin'])('requires %s', (field) => {
    expect(customerAddressSchema.safeParse({ ...input, [field]: undefined }).error?.flatten().fieldErrors).toHaveProperty(field);
  });
});

describe('address book', () => {
  let first: string;
  let second: string;

  it('refuses a barangay code that is not in the PSGC list, on its field', async () => {
    await expect(createAddress(owner, { ...input, barangayCode: 'nope' })).rejects.toMatchObject({ status: 400, fields: { barangayCode: expect.any(Array) } });
    expect(await listAddresses(owner)).toEqual([]);
  });

  it('makes the first address the default and takes the place names from the barangay', async () => {
    first = (await createAddress(owner, input)).id;
    second = (await createAddress(owner, { ...input, label: 'Work', streetAddress: `${TAG} Quezon Ave`, landmark: undefined })).id;
    const list = await listAddresses(owner);
    expect(list.map((a) => [a.id, a.isDefault])).toEqual([[first, true], [second, false]]);
    expect(list[0]).toMatchObject({ ...input, cityCode: barangay.city.code, regionCode: barangay.city.region.code });
    expect(list[0].line).toBe([input.streetAddress, barangay.name, barangay.city.name, barangay.city.province?.name, '8002'].filter(Boolean).join(', '));
  });

  it('moves the default, keeping exactly one', async () => {
    await setDefaultAddress(owner, second);
    expect((await listAddresses(owner)).map((a) => [a.id, a.isDefault])).toEqual([[second, true], [first, false]]);
  });

  it('gives only one default when two first addresses arrive together', async () => {
    const racer = await customer('racer');
    await Promise.all([createAddress(racer, input), createAddress(racer, input)]);
    expect((await listAddresses(racer)).filter((a) => a.isDefault)).toHaveLength(1);
  });

  it('answers 404 for another customer, and changes nothing', async () => {
    const notFound = { status: 404 };
    await expect(updateAddress(other, first, { ...input, streetAddress: 'taken over' })).rejects.toMatchObject(notFound);
    await expect(setDefaultAddress(other, first)).rejects.toMatchObject(notFound);
    await expect(deleteAddress(other, first)).rejects.toMatchObject(notFound);
    await expect(deleteAddress(owner, branchAddressId)).rejects.toMatchObject(notFound);
    expect(await listAddresses(other)).toEqual([]);
    expect((await listAddresses(owner)).find((a) => a.id === first)).toMatchObject({ streetAddress: input.streetAddress, isDefault: false });
  });

  it('updates an address and clears an emptied landmark', async () => {
    await updateAddress(owner, first, { ...input, streetAddress: `${TAG} Mabini St`, landmark: undefined });
    expect((await listAddresses(owner)).find((a) => a.id === first)).toMatchObject({ streetAddress: `${TAG} Mabini St`, landmark: '', isDefault: false });
  });

  it("refuses to place an order with another customer's address", async () => {
    await expect(placeOrder(other, order({ addressId: first }))).rejects.toMatchObject({ status: 404 });
    expect(await prisma.order.count({ where: { branchId } })).toBe(0);
  });

  it('snapshots the saved address into the order, over anything the client sent', async () => {
    const placed = await placeOrder(owner, order({ addressId: second, deliveryAddress: { line: 'somewhere else', lat: 1, lng: 1 } }));
    const { city } = barangay;
    expect(placed.deliveryAddress).toEqual({
      label: 'Work',
      line: [`${TAG} Quezon Ave`, barangay.name, city.name, city.province?.name, '8002'].filter(Boolean).join(', '),
      regionCode: city.region.code, regionName: city.region.name,
      provinceCode: city.province?.code ?? null, provinceName: city.province?.name ?? null,
      cityCode: city.code, cityName: city.name,
      barangayCode: barangay.code, barangayName: barangay.name,
      postalCode: '8002', streetAddress: `${TAG} Quezon Ave`, landmark: undefined,
      latitude: input.pin.lat, longitude: input.pin.lng,
      lat: input.pin.lat, lng: input.pin.lng,
    });
    expect(placed.deliveryFeeCents).toBe(9000);
  });

  it("keeps the order's rider instructions when the customer typed some for this order", async () => {
    const placed = await placeOrder(owner, order({ addressId: second, deliveryAddress: { landmark: '  Ring twice  ' } }));
    expect(placed.deliveryAddress).toMatchObject({ landmark: 'Ring twice', streetAddress: `${TAG} Quezon Ave` });
  });

  it('deletes for good, hands the default on, and leaves placed orders as they were', async () => {
    const before = await prisma.order.findMany({ where: { branchId }, select: { id: true, deliveryAddress: true }, orderBy: { id: 'asc' } });
    await deleteAddress(owner, second);
    expect(await prisma.address.findUnique({ where: { id: second } })).toBeNull();
    expect((await listAddresses(owner)).map((a) => [a.id, a.isDefault])).toEqual([[first, true]]);
    expect(await prisma.order.findMany({ where: { branchId }, select: { id: true, deliveryAddress: true }, orderBy: { id: 'asc' } })).toEqual(before);
  });
});
