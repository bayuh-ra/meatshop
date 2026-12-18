// Physical count against a real Postgres (the Neon "test" branch). Fixtures (own branches, products, stock) are tagged
// with STAMP and removed in afterAll, so no in-progress count is ever left on a shared branch.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/db';
import { HttpError } from '../../lib/http';
import type { SessionUser } from '../../lib/auth/session';
import { completeCount, getCount, listCounts, saveCountLines, startCount } from '../../services/inventory/physical-counts';
import { addStock, takeStock } from '../../services/inventory/stock';
import { listStockLevels } from '../../services/inventory/levels';
import { manilaToday } from '../../lib/manila-date';

const STAMP = Date.now().toString();
const TAG = `ZZ cnt ${STAMP}`;
const CODE = `CT${STAMP.slice(-6)}`;
let admin: SessionUser;
let staffB: SessionUser;
let A: string;
let B: string;
let kgA: string; // kg product at A: 1000 g (3 days) + 500 g (10 days) + 300 g expired
let pcA: string; // piece product at A: 10 (5 days) + 4 (20 days)
let noneA: string; // piece product at A, no batch at all
let kgB: string; // the kg product at B, no stock
let countA: string;
let pcLateBatch: string;

/** A Manila date `n` days from today. */
const addDays = (n: number) => new Date(new Date(`${manilaToday()}T00:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);

async function failure(p: Promise<unknown>): Promise<HttpError> {
  const err = await p.then(() => null, (e: unknown) => e);
  expect(err).toBeInstanceOf(HttpError);
  return err as HttpError;
}

const stockIn = (branchProductId: string, quantity: number, expiryDate: string) =>
  prisma.$transaction((tx) => addStock(tx, { branchProductId, quantity, expiryDate, type: 'adjustment', reason: 'fixture', userId: admin.id }));

beforeAll(async () => {
  const u = await prisma.user.findFirstOrThrow({ where: { userType: 'super_admin' }, select: { id: true, email: true, roleId: true } });
  admin = { id: u.id, email: u.email, userType: 'admin', status: 'active', roleId: u.roleId, branchId: null, roleScope: 'all_branches' };
  const branch = (key: string) =>
    prisma.branch
      .create({ data: { code: `${CODE}${key}`, name: `${TAG} ${key}`, phone: '09170000000', status: 'paused', deliveryEnabled: false, pickupEnabled: false }, select: { id: true } })
      .then((b) => b.id);
  A = await branch('A');
  B = await branch('B');
  staffB = { ...admin, userType: 'branch_staff', branchId: B, roleScope: 'own_branch' };
  const product = (sku: string, unit: 'kg' | 'piece', branches: string[]) =>
    prisma.product.create({
      data: {
        sku, name: `${TAG} ${sku}`, posName: `${TAG} ${sku}`, unit, soldByWeight: unit === 'kg', storage: 'fresh', specialDiscountEligible: false, isActive: true,
        branchProducts: { create: branches.map((branchId) => ({ branchId, priceCents: 30000, isAvailable: true, reorderPoint: 0 })) },
      },
      select: { id: true, branchProducts: { select: { id: true, branchId: true } } },
    });
  const kg = await product(`${CODE}1`, 'kg', [A, B]);
  kgA = kg.branchProducts.find((b) => b.branchId === A)!.id;
  kgB = kg.branchProducts.find((b) => b.branchId === B)!.id;
  pcA = (await product(`${CODE}2`, 'piece', [A])).branchProducts[0].id;
  noneA = (await product(`${CODE}3`, 'piece', [A])).branchProducts[0].id;

  await stockIn(kgA, 1000, addDays(3));
  await stockIn(kgA, 500, addDays(10));
  await stockIn(kgA, 300, addDays(-2)); // expired: never part of expected
  await stockIn(pcA, 10, addDays(5));
  pcLateBatch = (await stockIn(pcA, 4, addDays(20))).batchId;
});

afterAll(async () => {
  const bps = [kgA, pcA, noneA, kgB];
  await prisma.physicalCount.deleteMany({ where: { branchId: { in: [A, B] } } }); // lines cascade
  await prisma.inventoryMovement.deleteMany({ where: { branchProductId: { in: bps } } });
  await prisma.inventoryBatch.deleteMany({ where: { branchProductId: { in: bps } } });
  await prisma.branchProduct.deleteMany({ where: { branchId: { in: [A, B] } } });
  await prisma.product.deleteMany({ where: { sku: { startsWith: CODE } } });
  await prisma.branch.deleteMany({ where: { id: { in: [A, B] } } });
  await prisma.$disconnect();
});

describe('startCount', () => {
  it('snapshots expected = non-expired on hand for every product of the branch; nothing counted yet', async () => {
    countA = (await startCount(admin, A)).id;
    const c = await getCount(admin, countA, true);
    expect(c).toMatchObject({ id: countA, branchId: A, status: 'in_progress', completedAt: null });
    expect(c.lines).toHaveLength(3);
    const line = (id: string) => c.lines.find((l) => l.branchProductId === id)!;
    expect(line(kgA)).toMatchObject({ expectedQty: 1500, expiredQty: 300, countedQty: null, unit: 'kg', hasOpenBatch: true });
    expect(line(pcA)).toMatchObject({ expectedQty: 14, expiredQty: 0, countedQty: null, hasOpenBatch: true });
    expect(line(noneA)).toMatchObject({ expectedQty: 0, countedQty: null, hasOpenBatch: false, expiryDate: null });
  });

  it('stores "not counted yet" as NULL in the database (no -1 sentinel)', async () => {
    const rows = await prisma.physicalCountLine.findMany({ where: { physicalCountId: countA }, select: { countedQty: true, expiryDate: true } });
    expect(rows.every((r) => r.countedQty === null && r.expiryDate === null)).toBe(true);
  });

  it('a second start for the same branch while one is in progress answers 409', async () => {
    const err = await failure(startCount(admin, A));
    expect(err.status).toBe(409);
    expect(await prisma.physicalCount.count({ where: { branchId: A, status: 'in_progress' } })).toBe(1);
  });

  it('two starts at the same moment: one count, the other gets 409', async () => {
    const results = await Promise.allSettled([startCount(admin, B), startCount(admin, B)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect((rejected.reason as HttpError).status).toBe(409);
    expect(await prisma.physicalCount.count({ where: { branchId: B, status: 'in_progress' } })).toBe(1);
  });

  it('lists the counts of a branch, newest first', async () => {
    const { counts } = await listCounts(admin, A, true);
    expect(counts[0]).toMatchObject({ id: countA, status: 'in_progress', lineCount: 3, countedCount: 0 });
  });
});

describe('branch scope', () => {
  it('staff of another branch get 403 on list, view, start, save and complete', async () => {
    expect((await failure(listCounts(staffB, A, true))).status).toBe(403);
    expect((await failure(getCount(staffB, countA, true))).status).toBe(403);
    expect((await failure(startCount(staffB, A))).status).toBe(403);
    expect((await failure(saveCountLines(staffB, countA, [{ branchProductId: kgA, counted: '1' }]))).status).toBe(403);
    expect((await failure(completeCount(staffB, countA, []))).status).toBe(403);
    expect((await getCount(admin, countA, true)).lines.every((l) => l.countedQty === null)).toBe(true);
  });
});

describe('saveCountLines', () => {
  it('a sale after the start does not change expected (accepted: expected is the snapshot at start)', async () => {
    await prisma.$transaction((tx) => takeStock(tx, { branchProductId: kgA, quantity: 200, type: 'sale', userId: admin.id }));
    const c = await getCount(admin, countA, true);
    expect(c.lines.find((l) => l.branchProductId === kgA)?.expectedQty).toBe(1500);
  });

  it('saves counted quantities in the product unit; blank clears', async () => {
    await saveCountLines(admin, countA, [
      { branchProductId: kgA, counted: '1.2' },
      { branchProductId: pcA, counted: '16' },
    ]);
    let c = await getCount(admin, countA, true);
    expect(c.lines.find((l) => l.branchProductId === kgA)?.countedQty).toBe(1200);
    expect(c.lines.find((l) => l.branchProductId === pcA)?.countedQty).toBe(16);

    await saveCountLines(admin, countA, [{ branchProductId: pcA, counted: null }]);
    expect((await prisma.physicalCountLine.findFirstOrThrow({ where: { physicalCountId: countA, branchProductId: pcA } })).countedQty).toBeNull();
    c = await getCount(admin, countA, true);
    expect(c.lines.find((l) => l.branchProductId === pcA)?.countedQty).toBeNull();
    await saveCountLines(admin, countA, [{ branchProductId: pcA, counted: '16' }]);
  });

  it('a product that is not in this count, or a bad quantity, answers 400', async () => {
    expect((await failure(saveCountLines(admin, countA, [{ branchProductId: kgB, counted: '1' }]))).status).toBe(400);
    expect((await failure(saveCountLines(admin, countA, [{ branchProductId: pcA, counted: '2.5' }]))).status).toBe(400);
  });
});

describe('completeCount', () => {
  it('with nothing counted answers 400 and changes nothing', async () => {
    const bCount = (await listCounts(admin, B, true)).counts[0].id;
    const err = await failure(completeCount(admin, bCount, []));
    expect(err.status).toBe(400);
    expect((await prisma.physicalCount.findUniqueOrThrow({ where: { id: bCount } })).status).toBe('in_progress');
    expect(await prisma.inventoryMovement.count({ where: { physicalCountId: bCount } })).toBe(0);
  });

  it('counted > expected with no batch and no expiry date answers 400 "Enter an expiry date"; nothing changes', async () => {
    const err = await failure(completeCount(admin, countA, [{ branchProductId: noneA, counted: '3' }]));
    expect(err.status).toBe(400);
    expect(err.message).toBe('Enter an expiry date');
    expect((await prisma.physicalCount.findUniqueOrThrow({ where: { id: countA } })).status).toBe('in_progress');
    expect(await prisma.inventoryMovement.count({ where: { physicalCountId: countA } })).toBe(0);
    expect(await prisma.inventoryBatch.count({ where: { branchProductId: noneA } })).toBe(0);
  });

  it('a past expiry date for the new batch answers 400', async () => {
    const err = await failure(completeCount(admin, countA, [{ branchProductId: noneA, counted: '3', expiryDate: addDays(-1) }]));
    expect(err.status).toBe(400);
    expect((await prisma.physicalCount.findUniqueOrThrow({ where: { id: countA } })).status).toBe('in_progress');
  });

  it('Save keeps a line\'s expiry date (it survives a reload)', async () => {
    await saveCountLines(admin, countA, [{ branchProductId: noneA, counted: '3', expiryDate: addDays(30) }]);
    const line = (await getCount(admin, countA, true)).lines.find((l) => l.branchProductId === noneA)!;
    expect(line).toMatchObject({ countedQty: 3, expiryDate: addDays(30) });
  });

  it('completes: lower → FEFO count_correction; higher → latest-expiring batch; no batch → new batch (saved expiry)', async () => {
    const r = await completeCount(admin, countA, []);
    expect(r).toEqual({ id: countA, corrections: 3 });

    const count = await prisma.physicalCount.findUniqueOrThrow({ where: { id: countA } });
    expect(count.status).toBe('completed');
    expect(count.completedAt).toBeInstanceOf(Date);

    const mv = await prisma.inventoryMovement.findMany({ where: { physicalCountId: countA }, include: { batch: true } });
    expect(mv.every((m) => m.type === 'count_correction' && m.userId === admin.id)).toBe(true);

    // kg: counted 1200 vs expected 1500 → −300 from the earliest-expiring batch (3 days: 1000 − 200 sold = 800 → 500).
    const kgMv = mv.filter((m) => m.branchProductId === kgA);
    expect(kgMv).toHaveLength(1);
    expect(kgMv[0].quantity).toBe(-300);
    expect(kgMv[0].batch?.expiryDate.toISOString().slice(0, 10)).toBe(addDays(3));
    // Accepted behaviour: the correction is counted − expected (snapshot), applied to today's stock: 1300 − 300 = 1000.
    // The expired 300 g batch is untouched.
    const kgBatches = await prisma.inventoryBatch.findMany({ where: { branchProductId: kgA }, orderBy: { expiryDate: 'asc' } });
    expect(kgBatches.map((b) => b.quantity)).toEqual([300, 500, 500]);

    // piece: counted 16 vs expected 14 → +2 into the latest-expiring non-expired batch (20 days: 4 → 6).
    const pcMv = mv.filter((m) => m.branchProductId === pcA);
    expect(pcMv).toHaveLength(1);
    expect(pcMv[0]).toMatchObject({ quantity: 2, batchId: pcLateBatch });
    expect((await prisma.inventoryBatch.findUniqueOrThrow({ where: { id: pcLateBatch } })).quantity).toBe(6);

    // no batch: +3 as a new batch with the entered expiry date.
    const noneMv = mv.filter((m) => m.branchProductId === noneA);
    expect(noneMv).toHaveLength(1);
    expect(noneMv[0].quantity).toBe(3);
    expect(noneMv[0].batch?.expiryDate.toISOString().slice(0, 10)).toBe(addDays(30));

    const levels = await listStockLevels(admin, A);
    expect(levels.find((l) => l.branchProductId === kgA)?.onHand).toBe(1000);
    expect(levels.find((l) => l.branchProductId === pcA)?.onHand).toBe(16);
    expect(levels.find((l) => l.branchProductId === noneA)?.onHand).toBe(3);
  });

  it('a completed count cannot be edited or completed again (409)', async () => {
    expect((await failure(saveCountLines(admin, countA, [{ branchProductId: kgA, counted: '5' }]))).status).toBe(409);
    expect((await failure(completeCount(admin, countA, []))).status).toBe(409);
    expect((await getCount(admin, countA, true)).lines.find((l) => l.branchProductId === kgA)?.countedQty).toBe(1200);
  });

  it('products not counted keep their stock; the count is labelled and priced by what was counted', async () => {
    const id = (await startCount(admin, A)).id;
    await prisma.product.updateMany({ where: { sku: `${CODE}2` }, data: { costPriceCents: 5000 } });
    const before = await listStockLevels(admin, A);
    expect(await completeCount(admin, id, [{ branchProductId: pcA, counted: '15' }])).toEqual({ id, corrections: 1 });
    const after = await listStockLevels(admin, A);
    const onHand = (rows: typeof after, bp: string) => rows.find((l) => l.branchProductId === bp)?.onHand;
    expect(onHand(after, pcA)).toBe(15);
    expect([onHand(after, kgA), onHand(after, noneA)]).toEqual([onHand(before, kgA), onHand(before, noneA)]);
    expect(await prisma.inventoryMovement.count({ where: { physicalCountId: id } })).toBe(1);
    expect((await listCounts(admin, A, true)).counts[0]).toMatchObject({ id, lineCount: 3, countedCount: 1, label: 'No category', differenceCents: -5000 });
    expect((await listCounts(admin, A, false)).counts[0].differenceCents).toBeNull();
    expect((await getCount(admin, id, false)).lines.every((l) => l.unitCostCents === null)).toBe(true);
    await prisma.physicalCount.delete({ where: { id } }).catch(async () => {
      await prisma.inventoryMovement.deleteMany({ where: { physicalCountId: id } });
      await prisma.physicalCount.delete({ where: { id } });
    });
  });

  it('a new count can start once the last one is completed', async () => {
    const next = await startCount(admin, A);
    const c = await getCount(admin, next.id, true);
    expect(c.lines.find((l) => l.branchProductId === kgA)?.expectedQty).toBe(1000);
    const { counts } = await listCounts(admin, A, true);
    expect(counts.map((x) => x.status)).toEqual(['in_progress', 'completed']);
    expect(counts[1]).toMatchObject({ id: countA, countedCount: 3, differenceCount: 3 });
  });

  it('counting 0 takes everything; lower than today\'s stock allows → 409 and nothing changes', async () => {
    const bCount = (await listCounts(admin, B, true)).counts[0].id;
    await stockIn(kgB, 400, addDays(4));
    // Expected at B was 0 (snapshot before stock arrived). Counting 0 → no change needed.
    const r = await completeCount(admin, bCount, [{ branchProductId: kgB, counted: '0' }]);
    expect(r.corrections).toBe(0);

    const second = (await startCount(admin, B)).id; // expected 400
    await prisma.$transaction((tx) => takeStock(tx, { branchProductId: kgB, quantity: 300, type: 'sale', userId: admin.id })); // 100 left
    const err = await failure(completeCount(admin, second, [{ branchProductId: kgB, counted: '0' }])); // −400 but only 100 left
    expect(err.status).toBe(409);
    expect((await prisma.physicalCount.findUniqueOrThrow({ where: { id: second } })).status).toBe('in_progress');
    expect(await prisma.inventoryMovement.count({ where: { physicalCountId: second } })).toBe(0);
  });
});

describe('waiting deliveries block a count', () => {
  let C: string;
  let bpC: string;
  let supplierId: string;
  const waiting: string[] = [];

  beforeAll(async () => {
    C = (await prisma.branch.create({ data: { code: `${CODE}C`, name: `${TAG} C`, phone: '09170000000', status: 'paused', deliveryEnabled: false, pickupEnabled: false }, select: { id: true } })).id;
    const product = await prisma.product.create({
      data: {
        sku: `${CODE}9`, name: `${TAG} 9`, posName: `${TAG} 9`, unit: 'piece', soldByWeight: false, storage: 'fresh', specialDiscountEligible: false, isActive: true,
        branchProducts: { create: [{ branchId: C, priceCents: 100, isAvailable: true, reorderPoint: 0 }] },
      },
      select: { branchProducts: { select: { id: true } } },
    });
    bpC = product.branchProducts[0].id;
    supplierId = (await prisma.supplier.create({ data: { name: `${TAG} Mintal`, status: 'active' }, select: { id: true } })).id;
    for (const [i, sup] of [supplierId, null].entries()) {
      const r = await prisma.receiving.create({
        data: { number: `RCV-${CODE}C-${i}`, branchId: C, supplierId: sup, receiptNo: `W${i}`, status: 'awaiting_approval', receivedById: admin.id, receivedAt: new Date() },
        select: { id: true },
      });
      waiting.push(r.id);
    }
  });

  afterAll(async () => {
    await prisma.physicalCount.deleteMany({ where: { branchId: C } });
    await prisma.receiving.deleteMany({ where: { id: { in: waiting } } });
    await prisma.supplier.deleteMany({ where: { id: supplierId } });
    await prisma.branchProduct.deleteMany({ where: { id: bpC } });
    await prisma.branch.deleteMany({ where: { id: C } });
  });

  it('answers 409 naming the waiting suppliers, then starts once they are decided', async () => {
    const err = await failure(startCount(admin, C));
    expect([err.status, err.message]).toEqual([409, `Approve or reject the 2 waiting deliveries first (${TAG} Mintal, No supplier).`]);
    expect(await prisma.physicalCount.count({ where: { branchId: C } })).toBe(0);

    await prisma.receiving.update({ where: { id: waiting[1] }, data: { status: 'rejected' } });
    expect((await failure(startCount(admin, C))).message).toBe(`Approve or reject the 1 waiting delivery first (${TAG} Mintal).`);

    await prisma.receiving.update({ where: { id: waiting[0] }, data: { status: 'posted' } });
    expect((await startCount(admin, C)).id).toBeTruthy();
  });
});
