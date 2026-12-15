// Inventory stock core against a real Postgres (the Neon "test" branch).
// Fixture: one branch product with three batches (expired yesterday 500 g, expires today 300 g,
// expires next week 1000 g). Everything is tagged with STAMP and removed in afterAll.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/db';
import { HttpError } from '../../lib/http';
import { manilaToday } from '../../lib/manila-date';
import type { SessionUser } from '../../lib/auth/session';
import { addStock, takeStock } from '../../services/inventory/stock';
import { adjustStock, listBatches, listStockLevels, setReorderPoint, writeOffExpired } from '../../services/inventory/levels';
import { listMovements } from '../../services/inventory/movements';

const STAMP = Date.now().toString();
const TAG = `ZZ stock ${STAMP}`;
const CODE = `ST${STAMP.slice(-6)}`;
let admin: SessionUser;
let staffA: SessionUser;
let staffB: SessionUser;
let A: string;
let B: string;
let productId: string;
let bpA: string;
let bpB: string;

const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const TODAY = manilaToday();
const YESTERDAY = addDays(TODAY, -1);
const NEXT_WEEK = addDays(TODAY, 7);
const asDate = (d: string) => new Date(`${d}T00:00:00Z`);

async function failure(p: Promise<unknown>): Promise<HttpError> {
  const err = await p.then(() => null, (e: unknown) => e);
  expect(err).toBeInstanceOf(HttpError);
  return err as HttpError;
}

let batch: { expired: string; today: string; nextWeek: string };

/** Clears the fixture's movements and batches and puts back the three starting batches. */
async function reset() {
  await prisma.inventoryMovement.deleteMany({ where: { branchProductId: { in: [bpA, bpB] } } });
  await prisma.inventoryBatch.deleteMany({ where: { branchProductId: { in: [bpA, bpB] } } });
  const make = (qty: number, expiry: string, minutesAgo: number) =>
    prisma.inventoryBatch
      .create({
        data: {
          branchProductId: bpA, initialQuantity: qty, quantity: qty, expiryDate: asDate(expiry),
          receivedAt: new Date(Date.now() - minutesAgo * 60_000), batchCode: `${CODE}-${expiry}`,
        },
        select: { id: true },
      })
      .then((b) => b.id);
  batch = { expired: await make(500, YESTERDAY, 30), today: await make(300, TODAY, 20), nextWeek: await make(1000, NEXT_WEEK, 10) };
}

const qtyOf = async (id: string) => (await prisma.inventoryBatch.findUniqueOrThrow({ where: { id }, select: { quantity: true } })).quantity;
const movements = () => prisma.inventoryMovement.findMany({ where: { branchProductId: bpA }, orderBy: { createdAt: 'asc' } });
const rowA = async () => (await listStockLevels(admin, A)).find((r) => r.branchProductId === bpA)!;

beforeAll(async () => {
  const u = await prisma.user.findFirstOrThrow({ where: { userType: 'super_admin' }, select: { id: true, email: true, roleId: true } });
  admin = { id: u.id, email: u.email, userType: 'admin', status: 'active', roleId: u.roleId, branchId: null, roleScope: 'all_branches' };
  const branch = (key: string) =>
    prisma.branch
      .create({ data: { code: `${CODE}${key}`, name: `${TAG} ${key}`, phone: '09170000000', status: 'paused', deliveryEnabled: false, pickupEnabled: false }, select: { id: true } })
      .then((b) => b.id);
  A = await branch('A');
  B = await branch('B');
  staffA = { ...admin, userType: 'branch_staff', branchId: A, roleScope: 'own_branch' };
  staffB = { ...admin, userType: 'branch_staff', branchId: B, roleScope: 'own_branch' };
  const p = await prisma.product.create({
    data: {
      sku: `${CODE}1`, name: `${TAG} Belly`, posName: `${TAG} Belly`, unit: 'kg', soldByWeight: true, storage: 'fresh',
      specialDiscountEligible: false, isActive: true,
      branchProducts: { create: [{ branchId: A, priceCents: 30000, isAvailable: true, reorderPoint: 0 }, { branchId: B, priceCents: 30000, isAvailable: true, reorderPoint: 0 }] },
    },
    select: { id: true, branchProducts: { select: { id: true, branchId: true } } },
  });
  productId = p.id;
  bpA = p.branchProducts.find((b) => b.branchId === A)!.id;
  bpB = p.branchProducts.find((b) => b.branchId === B)!.id;
  await reset();
});

afterAll(async () => {
  await prisma.inventoryMovement.deleteMany({ where: { branchProductId: { in: [bpA, bpB] } } });
  await prisma.inventoryBatch.deleteMany({ where: { branchProductId: { in: [bpA, bpB] } } });
  await prisma.branchProduct.deleteMany({ where: { productId } });
  await prisma.product.deleteMany({ where: { id: productId } });
  await prisma.branch.deleteMany({ where: { id: { in: [A, B] } } });
  await prisma.$disconnect();
});

describe('stock levels', () => {
  it('on hand counts batches expiring today or later; the expired batch is shown apart', async () => {
    const r = await rowA();
    expect(r).toMatchObject({ productId, sku: `${CODE}1`, name: `${TAG} Belly`, unit: 'kg', onHand: 1300, expiredQty: 500, reorderPoint: 0 });
    expect(r.statuses).toEqual(['in_stock', 'expired']);
  });

  it('batches lists the batches that still hold stock, earliest expiry first', async () => {
    const rows = await listBatches(admin, bpA);
    expect(rows.map((b) => [b.quantity, b.expiryDate, b.expired])).toEqual([[500, YESTERDAY, true], [300, TODAY, false], [1000, NEXT_WEEK, false]]);
  });
});

describe('takeStock', () => {
  it('takes 400: 300 from the batch expiring today, then 100 from next week; two movements', async () => {
    await reset();
    const taken = await prisma.$transaction((tx) => takeStock(tx, { branchProductId: bpA, quantity: 400, type: 'adjustment', reason: 'test', userId: admin.id }));
    expect(taken).toEqual([
      { batchId: batch.today, quantity: 300, expiryDate: TODAY },
      { batchId: batch.nextWeek, quantity: 100, expiryDate: NEXT_WEEK },
    ]);
    expect(await qtyOf(batch.expired)).toBe(500);
    expect(await qtyOf(batch.today)).toBe(0);
    expect(await qtyOf(batch.nextWeek)).toBe(900);
    const mv = await movements();
    expect(mv.map((m) => [m.batchId, m.type, m.quantity, m.userId, m.reason])).toEqual(
      expect.arrayContaining([
        [batch.today, 'adjustment', -300, admin.id, 'test'],
        [batch.nextWeek, 'adjustment', -100, admin.id, 'test'],
      ]),
    );
    expect(mv).toHaveLength(2);
    expect((await rowA()).onHand).toBe(900);
  });

  it('taking more than on hand answers 409 NOT_ENOUGH_STOCK and changes nothing', async () => {
    await reset();
    const err = await failure(prisma.$transaction((tx) => takeStock(tx, { branchProductId: bpA, quantity: 2000, type: 'wastage', userId: admin.id })));
    expect([err.status, err.code, err.message]).toEqual([409, 'NOT_ENOUGH_STOCK', `${TAG} Belly: only 1.3 kg left`]);
    expect([await qtyOf(batch.expired), await qtyOf(batch.today), await qtyOf(batch.nextWeek)]).toEqual([500, 300, 1000]);
    expect(await movements()).toHaveLength(0);
  });

  it('two takers of 1000 at once: one succeeds, one gets 409, 300 left', async () => {
    await reset();
    const take = () => prisma.$transaction((tx) => takeStock(tx, { branchProductId: bpA, quantity: 1000, type: 'adjustment', userId: admin.id }));
    const results = await Promise.allSettled([take(), take()]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const bad = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    expect(bad).toHaveLength(1);
    expect((bad[0].reason as HttpError).code).toBe('NOT_ENOUGH_STOCK');
    expect((await rowA()).onHand).toBe(300);
    expect((await movements()).reduce((s, m) => s + m.quantity, 0)).toBe(-1000);
  });
});

describe('addStock', () => {
  it('makes a new batch and a positive movement', async () => {
    await reset();
    const { batchId } = await prisma.$transaction((tx) =>
      addStock(tx, { branchProductId: bpA, quantity: 250, expiryDate: NEXT_WEEK, batchCode: 'B-1', unitCostCents: 12000, type: 'adjustment', reason: 'found', userId: admin.id }),
    );
    const b = await prisma.inventoryBatch.findUniqueOrThrow({ where: { id: batchId } });
    expect(b).toMatchObject({ branchProductId: bpA, quantity: 250, initialQuantity: 250, batchCode: 'B-1', unitCostCents: 12000 });
    expect(b.expiryDate.toISOString().slice(0, 10)).toBe(NEXT_WEEK);
    const mv = await movements();
    expect(mv.map((m) => [m.batchId, m.type, m.quantity])).toEqual([[batchId, 'adjustment', 250]]);
  });
});

describe('write off expired', () => {
  it('moves the expired 500 to 0 with an expiry_write_off movement; on hand unchanged', async () => {
    await reset();
    expect(await writeOffExpired(admin, { branchProductId: bpA })).toEqual({ quantity: 500 });
    expect(await qtyOf(batch.expired)).toBe(0);
    const mv = await movements();
    expect(mv.map((m) => [m.batchId, m.type, m.quantity])).toEqual([[batch.expired, 'expiry_write_off', -500]]);
    const r = await rowA();
    expect([r.onHand, r.expiredQty, r.statuses]).toEqual([1300, 0, ['in_stock']]);
  });

  it('nothing expired answers 400', async () => {
    expect((await failure(writeOffExpired(admin, { branchProductId: bpA }))).status).toBe(400);
  });
});

describe('adjustStock', () => {
  it('adding needs an expiry date', async () => {
    await reset();
    const err = await failure(adjustStock(admin, { branchProductId: bpA, direction: 'add', quantity: '2', reasonType: 'adjustment', note: 'found' }));
    expect(err.status).toBe(400);
    expect(err.fields).toHaveProperty('expiryDate');
    expect(await movements()).toHaveLength(0);
  });

  it('adding 2 kg with an expiry date makes a 2000 g batch', async () => {
    await adjustStock(admin, { branchProductId: bpA, direction: 'add', quantity: '2', reasonType: 'adjustment', note: 'found', expiryDate: NEXT_WEEK });
    expect((await rowA()).onHand).toBe(3300);
    const mv = await movements();
    expect(mv.map((m) => [m.type, m.quantity, m.reason])).toEqual([['adjustment', 2000, 'found']]);
  });

  it('removing 0.35 kg as wastage takes FEFO and writes wastage movements', async () => {
    await adjustStock(admin, { branchProductId: bpA, direction: 'remove', quantity: '0.35', reasonType: 'wastage', note: 'dropped' });
    expect(await qtyOf(batch.today)).toBe(0);
    expect(await qtyOf(batch.nextWeek)).toBe(950);
    expect((await movements()).filter((m) => m.type === 'wastage').map((m) => m.quantity).sort()).toEqual([-300, -50].sort());
  });

  it('a past expiry date is refused', async () => {
    const err = await failure(adjustStock(admin, { branchProductId: bpA, direction: 'add', quantity: '1', reasonType: 'adjustment', note: 'x', expiryDate: YESTERDAY }));
    expect(err.status).toBe(400);
  });

  it('a kg quantity with 4 decimals is refused', async () => {
    const err = await failure(adjustStock(admin, { branchProductId: bpA, direction: 'remove', quantity: '0.0004', reasonType: 'adjustment', note: 'x' }));
    expect(err.status).toBe(400);
  });
});

describe('reorder point', () => {
  it('is typed in kg and stored in grams; drives Low', async () => {
    await reset();
    await setReorderPoint(admin, { branchProductId: bpA, reorderPoint: '1.5' });
    const r = await rowA();
    expect(r.reorderPoint).toBe(1500);
    expect(r.statuses).toEqual(['low', 'expired']);
    await setReorderPoint(admin, { branchProductId: bpA, reorderPoint: '0' });
    expect((await rowA()).reorderPoint).toBe(0);
  });
});

describe('branch scope', () => {
  it('branch staff can work on their own branch', async () => {
    await reset();
    expect((await listStockLevels(staffA, A)).some((r) => r.branchProductId === bpA)).toBe(true);
    await adjustStock(staffA, { branchProductId: bpA, direction: 'remove', quantity: '0.1', reasonType: 'adjustment', note: 'own' });
    expect((await rowA()).onHand).toBe(1200);
  });

  it('branch staff on another branch get 403 and nothing changes', async () => {
    await reset();
    const calls = [
      () => listStockLevels(staffB, A),
      () => listBatches(staffB, bpA),
      () => adjustStock(staffB, { branchProductId: bpA, direction: 'remove', quantity: '0.1', reasonType: 'adjustment', note: 'x' }),
      () => writeOffExpired(staffB, { branchProductId: bpA }),
      () => setReorderPoint(staffB, { branchProductId: bpA, reorderPoint: '5' }),
      () => listMovements(staffB, { branchId: A, hideSales: false }),
    ];
    for (const c of calls) expect((await failure(c())).status).toBe(403);
    expect([await qtyOf(batch.expired), await qtyOf(batch.today), await qtyOf(batch.nextWeek)]).toEqual([500, 300, 1000]);
    expect(await movements()).toHaveLength(0);
  });
});

describe('movements list', () => {
  it('newest first with product, signed quantity and who; filters by type, search and hide sales', async () => {
    await reset();
    await adjustStock(admin, { branchProductId: bpA, direction: 'remove', quantity: '0.1', reasonType: 'wastage', note: 'first' });
    await adjustStock(admin, { branchProductId: bpA, direction: 'add', quantity: '1', reasonType: 'adjustment', note: 'second', expiryDate: NEXT_WEEK });
    await prisma.inventoryMovement.create({ data: { branchProductId: bpA, type: 'sale', quantity: -50, userId: admin.id } });

    const all = await listMovements(admin, { branchId: A, hideSales: false, q: CODE });
    expect(all.map((m) => [m.type, m.quantity])).toEqual([['sale', -50], ['adjustment', 1000], ['wastage', -100]]);
    expect(all[1]).toMatchObject({ productId, sku: `${CODE}1`, name: `${TAG} Belly`, unit: 'kg', reason: 'second' });
    expect(typeof all[1].byName).toBe('string');

    expect((await listMovements(admin, { branchId: A, hideSales: true, q: CODE })).map((m) => m.type)).toEqual(['adjustment', 'wastage']);
    expect((await listMovements(admin, { branchId: A, hideSales: false, type: 'wastage', q: 'belly' })).map((m) => m.type)).toEqual(['wastage']);
    expect(await listMovements(admin, { branchId: B, hideSales: false, q: CODE })).toEqual([]);
    expect(await listMovements(admin, { branchId: A, hideSales: false, q: CODE, from: '2020-01-01', to: '2020-01-02' })).toEqual([]);
    expect((await listMovements(admin, { branchId: A, hideSales: false, q: CODE, from: TODAY, to: TODAY })).length).toBe(3);
  });
});
