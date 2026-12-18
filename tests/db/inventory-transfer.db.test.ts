// Transfers against a real Postgres (the Neon "test" branch). Fixtures (own branches, products, stock) are tagged
// with STAMP and removed in afterAll.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/db';
import { HttpError } from '../../lib/http';
import type { SessionUser } from '../../lib/auth/session';
import { actOnTransfer, createTransfer, getTransfer, listTransfers } from '../../services/inventory/transfers';
import { receiveFromLocation } from '../../services/inventory/location-requests';
import { addStock } from '../../services/inventory/stock';
import { listStockLevels } from '../../services/inventory/levels';
import { manilaToday } from '../../lib/manila-date';
import type { TransferInput } from '../../schema/inventory';

const STAMP = Date.now().toString();
const TAG = `ZZ trf ${STAMP}`;
const CODE = `TR${STAMP.slice(-6)}`;
const DAY = manilaToday().replaceAll('-', '');
let admin: SessionUser;
let staffA: SessionUser;
let staffB: SessionUser;
let A: string;
let B: string;
let C: string;
let L: string; // a location (storage): nobody there uses the app
let belly: string; // kg product sold at A, B and C
let pc: string; // piece product sold at A only
let bellyA: string; // 1000 g (3 days) + 500 g (10 days) + 300 g expired
let bellyB: string;
let bellyC: string;
let bellyL: string;
let pcA: string;

/** A Manila date `n` days from today. */
const addDays = (n: number) => new Date(new Date(`${manilaToday()}T00:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);
const day = (d: Date) => d.toISOString().slice(0, 10);

async function failure(p: Promise<unknown>): Promise<HttpError> {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(HttpError);
  return err as HttpError;
}

const stockIn = (branchProductId: string, quantity: number, expiryDate: string) =>
  prisma.$transaction((tx) =>
    addStock(tx, { branchProductId, quantity, expiryDate, type: 'adjustment', reason: 'fixture', userId: admin.id }),
  );

const onHand = async (branchId: string, branchProductId: string) =>
  (await listStockLevels(admin, branchId)).find((r) => r.branchProductId === branchProductId)!.onHand;
const transferCount = () => prisma.stockTransfer.count({ where: { fromBranchId: { in: [A, B, C] } } });

const send = (over: Partial<TransferInput> = {}): TransferInput => ({
  mode: 'send',
  fromBranchId: A,
  toBranchId: B,
  note: 'For the weekend',
  lines: [{ productId: belly, quantity: '1.2' }],
  ...over,
});

beforeAll(async () => {
  const u = await prisma.user.findFirstOrThrow({ where: { userType: 'super_admin' }, select: { id: true, email: true, roleId: true } });
  admin = { id: u.id, email: u.email, userType: 'admin', status: 'active', roleId: u.roleId, branchId: null, roleScope: 'all_branches' };
  const branch = (key: string) =>
    prisma.branch
      .create({
        data: {
          code: `${CODE}${key}`,
          name: `${TAG} ${key}`,
          phone: '09170000000',
          status: 'paused',
          deliveryEnabled: false,
          pickupEnabled: false,
        },
        select: { id: true },
      })
      .then((b) => b.id);
  A = await branch('A');
  B = await branch('B');
  C = await branch('C');
  L = (
    await prisma.branch.create({
      data: {
        code: `${CODE}L`,
        name: `${TAG} L`,
        type: 'storage',
        phone: '',
        status: 'active',
        deliveryEnabled: false,
        pickupEnabled: false,
      },
      select: { id: true },
    })
  ).id;
  staffA = { ...admin, userType: 'branch_staff', branchId: A, roleScope: 'own_branch' };
  staffB = { ...admin, userType: 'branch_staff', branchId: B, roleScope: 'own_branch' };
  const product = (sku: string, unit: 'kg' | 'piece', branches: string[]) =>
    prisma.product.create({
      data: {
        sku,
        name: `${TAG} ${sku}`,
        posName: `${TAG} ${sku}`,
        unit,
        soldByWeight: unit === 'kg',
        storage: 'fresh',
        specialDiscountEligible: false,
        isActive: true,
        branchProducts: { create: branches.map((branchId) => ({ branchId, priceCents: 30000, isAvailable: true, reorderPoint: 0 })) },
      },
      select: { id: true, branchProducts: { select: { id: true, branchId: true } } },
    });
  const b = await product(`${CODE}1`, 'kg', [A, B, C, L]);
  belly = b.id;
  bellyA = b.branchProducts.find((x) => x.branchId === A)!.id;
  bellyB = b.branchProducts.find((x) => x.branchId === B)!.id;
  bellyC = b.branchProducts.find((x) => x.branchId === C)!.id;
  bellyL = b.branchProducts.find((x) => x.branchId === L)!.id;
  const p = await product(`${CODE}2`, 'piece', [A]);
  pc = p.id;
  pcA = p.branchProducts[0].id;

  await stockIn(bellyA, 1000, addDays(3));
  await stockIn(bellyA, 500, addDays(10));
  await stockIn(bellyA, 300, addDays(-2)); // expired: never sent
  await stockIn(pcA, 10, addDays(5));
});

afterAll(async () => {
  const bps = (await prisma.branchProduct.findMany({ where: { branchId: { in: [A, B, C, L] } }, select: { id: true } })).map((x) => x.id);
  await prisma.inventoryMovement.deleteMany({ where: { branchProductId: { in: bps } } });
  await prisma.inventoryBatch.deleteMany({ where: { branchProductId: { in: bps } } });
  await prisma.stockTransfer.deleteMany({ where: { fromBranchId: { in: [A, B, C, L] } } }); // lines cascade
  await prisma.branchProduct.deleteMany({ where: { id: { in: bps } } });
  await prisma.product.deleteMany({ where: { sku: { startsWith: CODE } } });
  await prisma.branch.deleteMany({ where: { id: { in: [A, B, C, L] } } });
  await prisma.$disconnect();
});

describe('createTransfer: send', () => {
  it('from = to answers 400 and creates nothing', async () => {
    const err = await failure(createTransfer(admin, send({ toBranchId: A })));
    expect(err.status).toBe(400);
    expect(await transferCount()).toBe(0);
  });

  it('a product not listed at the destination answers 400 "Not sold at <branch>" and creates nothing', async () => {
    const err = await failure(createTransfer(staffA, send({ lines: [{ productId: pc, quantity: '2' }] })));
    expect(err.status).toBe(400);
    expect(err.message).toBe(`Not sold at ${TAG} B`);
    expect(await transferCount()).toBe(0);
    expect(await onHand(A, pcA)).toBe(10);
  });

  it('more than on hand answers 409 and creates nothing', async () => {
    const err = await failure(createTransfer(staffA, send({ lines: [{ productId: belly, quantity: '2' }] })));
    expect(err.status).toBe(409);
    expect(await transferCount()).toBe(0);
    expect(await onHand(A, bellyA)).toBe(1500);
  });

  it('staff of the receiving branch cannot send from another branch (403)', async () => {
    expect((await failure(createTransfer(staffB, send()))).status).toBe(403);
    expect(await transferCount()).toBe(0);
  });

  let sent: string;
  it('send 1.2 kg A → B: dispatched; stock leaves A by FEFO as transfer_out with transferId', async () => {
    const r = await createTransfer(staffA, send());
    sent = r.id;
    expect(r).toMatchObject({ number: `TRF-${CODE}A-${DAY}-0001`, status: 'dispatched' });

    const t = await prisma.stockTransfer.findUniqueOrThrow({ where: { id: sent }, include: { lines: true } });
    expect(t).toMatchObject({ fromBranchId: A, toBranchId: B, status: 'dispatched', note: 'For the weekend', dispatchedById: staffA.id });
    expect(t.dispatchedAt).toBeInstanceOf(Date);
    expect(t.lines).toHaveLength(1);
    expect(t.lines[0]).toMatchObject({ branchProductId: bellyA, quantity: 1200 });
    expect(t.lines[0].batches).toEqual([
      { quantity: 1000, expiryDate: addDays(3) },
      { quantity: 200, expiryDate: addDays(10) },
    ]);

    const mv = await prisma.inventoryMovement.findMany({ where: { transferId: sent }, orderBy: { quantity: 'asc' } });
    expect(mv.map((m) => [m.type, m.quantity, m.branchProductId])).toEqual([
      ['transfer_out', -1000, bellyA],
      ['transfer_out', -200, bellyA],
    ]);
    expect(mv.every((m) => m.userId === staffA.id)).toBe(true);
    expect(await onHand(A, bellyA)).toBe(300);
    expect(await onHand(B, bellyB)).toBe(0);
  });

  it('receive by the sending branch answers 403 and nothing changes', async () => {
    expect((await failure(actOnTransfer(staffA, sent, 'receive'))).status).toBe(403);
    expect((await prisma.stockTransfer.findUniqueOrThrow({ where: { id: sent } })).status).toBe('dispatched');
  });

  it('a dispatched transfer cannot be declined (409)', async () => {
    expect((await failure(actOnTransfer(staffA, sent, 'decline'))).status).toBe(409);
  });

  it('receive by the receiving branch: new batches with the same expiries, transfer_in, received', async () => {
    const r = await actOnTransfer(staffB, sent, 'receive');
    expect(r).toMatchObject({ id: sent, status: 'received' });
    const t = await prisma.stockTransfer.findUniqueOrThrow({ where: { id: sent } });
    expect(t).toMatchObject({ status: 'received', receivedById: staffB.id });

    const batches = await prisma.inventoryBatch.findMany({ where: { branchProductId: bellyB }, orderBy: { expiryDate: 'asc' } });
    expect(batches.map((b) => [b.quantity, day(b.expiryDate)])).toEqual([
      [1000, addDays(3)],
      [200, addDays(10)],
    ]);
    const mv = await prisma.inventoryMovement.findMany({ where: { transferId: sent, type: 'transfer_in' }, orderBy: { quantity: 'asc' } });
    expect(mv.map((m) => [m.quantity, m.branchProductId, m.userId])).toEqual([
      [200, bellyB, staffB.id],
      [1000, bellyB, staffB.id],
    ]);
    expect(await onHand(B, bellyB)).toBe(1200);
  });

  it('receiving twice answers 409 and adds nothing', async () => {
    expect((await failure(actOnTransfer(staffB, sent, 'receive'))).status).toBe(409);
    expect(await onHand(B, bellyB)).toBe(1200);
  });
});

describe('request → dispatch / decline', () => {
  let req: string;
  it('B requests 0.2 kg from A: requested, no stock moves, numbered by the sending branch', async () => {
    const r = await createTransfer(staffB, {
      mode: 'request',
      fromBranchId: A,
      toBranchId: B,
      lines: [{ productId: belly, quantity: '0.2' }],
    });
    req = r.id;
    expect(r).toMatchObject({ number: `TRF-${CODE}A-${DAY}-0002`, status: 'requested' });
    const t = await prisma.stockTransfer.findUniqueOrThrow({ where: { id: req }, include: { lines: true } });
    expect(t).toMatchObject({ requestedById: staffB.id, dispatchedById: null });
    expect(t.lines[0].batches).toBeNull();
    expect(await prisma.inventoryMovement.count({ where: { transferId: req } })).toBe(0);
  });

  it('staff of the sending branch cannot request for another branch (403)', async () => {
    expect(
      (
        await failure(
          createTransfer(staffA, { mode: 'request', fromBranchId: B, toBranchId: C, lines: [{ productId: belly, quantity: '1' }] }),
        )
      ).status,
    ).toBe(403);
  });

  it('the requester cannot dispatch or decline it (403)', async () => {
    expect((await failure(actOnTransfer(staffB, req, 'dispatch'))).status).toBe(403);
    expect((await failure(actOnTransfer(staffB, req, 'decline'))).status).toBe(403);
    expect((await prisma.stockTransfer.findUniqueOrThrow({ where: { id: req } })).status).toBe('requested');
  });

  it('it cannot be received before it is dispatched (409)', async () => {
    expect((await failure(actOnTransfer(staffB, req, 'receive'))).status).toBe(409);
  });

  it('the sending branch dispatches it: transfer_out by FEFO, dispatched', async () => {
    const r = await actOnTransfer(staffA, req, 'dispatch');
    expect(r).toMatchObject({ status: 'dispatched' });
    const mv = await prisma.inventoryMovement.findMany({ where: { transferId: req } });
    expect(mv.map((m) => [m.type, m.quantity])).toEqual([['transfer_out', -200]]);
    const line = await prisma.stockTransferLine.findFirstOrThrow({ where: { transferId: req } });
    expect(line.batches).toEqual([{ quantity: 200, expiryDate: addDays(10) }]);
    expect(await onHand(A, bellyA)).toBe(100);
  });

  it('dispatching again answers 409', async () => {
    expect((await failure(actOnTransfer(staffA, req, 'dispatch'))).status).toBe(409);
    expect(await onHand(A, bellyA)).toBe(100);
  });

  it('dispatching more than on hand answers 409 and the status stays requested', async () => {
    const r = await createTransfer(staffB, {
      mode: 'request',
      fromBranchId: A,
      toBranchId: B,
      lines: [{ productId: belly, quantity: '5' }],
    });
    const err = await failure(actOnTransfer(staffA, r.id, 'dispatch'));
    expect(err.status).toBe(409);
    expect((await prisma.stockTransfer.findUniqueOrThrow({ where: { id: r.id } })).status).toBe('requested');
    expect(await prisma.inventoryMovement.count({ where: { transferId: r.id } })).toBe(0);
    expect(await onHand(A, bellyA)).toBe(100);

    // Decline only while requested: the sender declines it → cancelled; then it can't be dispatched.
    expect(await actOnTransfer(staffA, r.id, 'decline')).toMatchObject({ status: 'cancelled' });
    const t = await prisma.stockTransfer.findUniqueOrThrow({ where: { id: r.id } });
    expect(t).toMatchObject({ status: 'cancelled', cancelledById: staffA.id });
    expect((await failure(actOnTransfer(staffA, r.id, 'dispatch'))).status).toBe(409);
    expect((await failure(actOnTransfer(staffA, r.id, 'decline'))).status).toBe(409);
  });

  it('two dispatches of one transfer at once: one succeeds, the other gets 409', async () => {
    await stockIn(bellyA, 1000, addDays(6));
    const r = await createTransfer(admin, {
      mode: 'request',
      fromBranchId: A,
      toBranchId: B,
      lines: [{ productId: belly, quantity: '0.4' }],
    });
    const results = await Promise.allSettled([actOnTransfer(admin, r.id, 'dispatch'), actOnTransfer(staffA, r.id, 'dispatch')]);
    expect(results.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find((x) => x.status === 'rejected') as PromiseRejectedResult;
    expect((rejected.reason as HttpError).status).toBe(409);
    const mv = await prisma.inventoryMovement.findMany({ where: { transferId: r.id } });
    expect(mv.reduce((s, m) => s + m.quantity, 0)).toBe(-400);
  });
});

describe('receive re-checks', () => {
  it('the destination stopped selling the product → 400 "Not sold at <branch>", nothing changes', async () => {
    const r = await createTransfer(admin, send({ toBranchId: C, lines: [{ productId: belly, quantity: '0.1' }] }));
    await prisma.branchProduct.delete({ where: { id: bellyC } });
    const err = await failure(actOnTransfer(admin, r.id, 'receive'));
    expect(err.status).toBe(400);
    expect(err.message).toBe(`Not sold at ${TAG} C`);
    expect((await prisma.stockTransfer.findUniqueOrThrow({ where: { id: r.id } })).status).toBe('dispatched');
  });

  it('stock that expired on the way arrives as an expired batch (not refused)', async () => {
    const r = await createTransfer(admin, send({ lines: [{ productId: belly, quantity: '0.05' }] }));
    const line = await prisma.stockTransferLine.findFirstOrThrow({ where: { transferId: r.id } });
    await prisma.stockTransferLine.update({ where: { id: line.id }, data: { batches: [{ quantity: 50, expiryDate: addDays(-1) }] } });
    const before = await onHand(B, bellyB);
    await actOnTransfer(staffB, r.id, 'receive');
    const mv = await prisma.inventoryMovement.findFirstOrThrow({
      where: { transferId: r.id, type: 'transfer_in' },
      include: { batch: true },
    });
    expect([mv.quantity, day(mv.batch!.expiryDate)]).toEqual([50, addDays(-1)]);
    const row = (await listStockLevels(admin, B)).find((x) => x.branchProductId === bellyB)!;
    expect(row.onHand).toBe(before);
    expect(row.expiredQty).toBe(50);
  });
});

describe('requests from a location (label only: nobody there uses the app)', () => {
  let req: string;
  let line: string;
  const ask = () =>
    createTransfer(staffB, { mode: 'request', fromBranchId: L, toBranchId: B, lines: [{ productId: belly, quantity: '2' }] });
  const arrived = (quantity: string, expiryDate = addDays(6), batchCode?: string) => ({
    lines: [{ lineId: line, quantity, expiryDate, batchCode }],
  });

  it('sending to a location: stock leaves A at once (earliest expiry first), the location is untouched, done', async () => {
    await stockIn(bellyA, 400, addDays(1));
    const [aBefore, lBefore] = [await onHand(A, bellyA), await onHand(L, bellyL)];
    const r = await createTransfer(staffA, send({ toBranchId: L, lines: [{ productId: belly, quantity: '0.4' }] }));
    expect(r.status).toBe('received');
    expect(await onHand(A, bellyA)).toBe(aBefore - 400);
    expect(await onHand(L, bellyL)).toBe(lBefore);
    const t = await prisma.stockTransfer.findUniqueOrThrow({ where: { id: r.id }, include: { lines: true } });
    expect([t.dispatchedById, t.receivedById, t.receivedAt !== null]).toEqual([staffA.id, null, true]);
    expect(t.lines[0].batches).toEqual([{ quantity: 400, expiryDate: addDays(1) }]);
    const row = await getTransfer(staffA, r.id);
    expect([row.lines[0].receivedQty, row.lines[0].batches]).toEqual([400, [{ quantity: 400, expiryDate: addDays(1) }]]);
    // Nothing is left to do on it.
    expect((await failure(actOnTransfer(admin, r.id, 'receive'))).status).toBe(409);
  });

  it('a product the location does not carry can still be sent there', async () => {
    await stockIn(pcA, 2, addDays(5));
    const r = await createTransfer(staffA, send({ toBranchId: L, lines: [{ productId: pc, quantity: '1' }] }));
    expect(r.status).toBe('received');
  });

  it('B requests 2 kg from the location: requested, nothing moves', async () => {
    const r = await ask();
    req = r.id;
    line = (await prisma.stockTransferLine.findFirstOrThrow({ where: { transferId: req }, select: { id: true } })).id;
    expect(r.status).toBe('requested');
  });

  it('nobody can send or decline it for the location (409)', async () => {
    for (const action of ['dispatch', 'decline'] as const) {
      const err = await failure(actOnTransfer(admin, req, action));
      expect([err.status, err.message]).toEqual([409, `Nobody at ${TAG} L uses the app. ${TAG} B receives or cancels it.`]);
    }
  });

  it('getTransfer: the requesting branch can read it, another branch cannot (403)', async () => {
    const t = await getTransfer(staffB, req);
    expect(t).toMatchObject({
      number: expect.stringMatching(`^TRF-${CODE}L-`),
      status: 'requested',
      fromBranch: { id: L, type: 'storage' },
      toBranch: { id: B, type: 'store' },
    });
    expect(t.lines).toEqual([expect.objectContaining({ id: line, quantity: 2000, unit: 'kg', receivedQty: null })]);
    expect((await failure(getTransfer(staffA, req))).status).toBe(403);
  });

  it('only the requesting branch receives it (403 for another branch)', async () => {
    expect((await failure(receiveFromLocation(staffA, req, arrived('2')))).status).toBe(403);
  });

  it('nothing arrived (all 0) answers 400: cancel instead', async () => {
    const err = await failure(receiveFromLocation(staffB, req, arrived('0')));
    expect([err.status, err.fields?.lines]).toEqual([400, ['Nothing arrived? Cancel the request instead.']]);
  });

  it('a product that arrived needs an expiry date (400 on that line)', async () => {
    const err = await failure(receiveFromLocation(staffB, req, { lines: [{ lineId: line, quantity: '1' }] }));
    expect(err.fields).toEqual({ 'lines.0.expiryDate': ['Enter the expiry date'] });
  });

  it('every product of the request needs an amount (400)', async () => {
    const err = await failure(receiveFromLocation(staffB, req, { lines: [] }));
    expect(err.status).toBe(400);
  });

  it('receive 1.8 kg: B gets a new lot (transfer_in, no cost), the location is untouched, received', async () => {
    const before = await onHand(B, bellyB);
    expect(await receiveFromLocation(staffB, req, arrived('1.8', addDays(6), 'LOC-A12'))).toEqual({ id: req, status: 'received' });
    expect(await onHand(B, bellyB)).toBe(before + 1800);
    const batch = await prisma.inventoryBatch.findFirstOrThrow({ where: { branchProductId: bellyB, batchCode: 'LOC-A12' } });
    expect([batch.quantity, day(batch.expiryDate), batch.unitCostCents]).toEqual([1800, addDays(6), null]);
    const moves = await prisma.inventoryMovement.findMany({ where: { transferId: req } });
    expect(moves.map((m) => [m.type, m.quantity, m.branchProductId])).toEqual([['transfer_in', 1800, bellyB]]);
    expect(await prisma.inventoryBatch.count({ where: { branchProductId: bellyL } })).toBe(0);
    const t = await prisma.stockTransfer.findUniqueOrThrow({ where: { id: req } });
    expect([t.status, t.receivedById, t.dispatchedById]).toEqual(['received', staffB.id, null]);
    const row = (await listTransfers(staffB, B)).transfers.find((x) => x.id === req)!;
    expect(row.lines[0]).toMatchObject({ quantity: 2000, receivedQty: 1800 });
  });

  it('receiving twice answers 409 and adds nothing', async () => {
    const before = await onHand(B, bellyB);
    expect((await failure(receiveFromLocation(staffB, req, arrived('1')))).status).toBe(409);
    expect(await onHand(B, bellyB)).toBe(before);
  });

  it('the requesting branch can cancel a request to a location; twice answers 409', async () => {
    const { id } = await ask();
    expect((await failure(actOnTransfer(staffA, id, 'cancel'))).status).toBe(403);
    expect(await actOnTransfer(staffB, id, 'cancel')).toEqual({ id, status: 'cancelled' });
    expect((await failure(actOnTransfer(staffB, id, 'cancel'))).status).toBe(409);
  });

  it('a request between two branches is not cancelled this way (the other branch declines it)', async () => {
    const { id } = await createTransfer(staffB, {
      mode: 'request',
      fromBranchId: A,
      toBranchId: B,
      lines: [{ productId: belly, quantity: '0.1' }],
    });
    expect((await failure(actOnTransfer(staffB, id, 'cancel'))).status).toBe(400);
    expect((await failure(receiveFromLocation(staffB, id, { lines: [] }))).status).toBe(400);
    await actOnTransfer(staffA, id, 'decline');
  });
});

describe('listTransfers', () => {
  it('lists transfers in and out of the branch, newest first, with lines', async () => {
    const { transfers, branches } = await listTransfers(staffA, A);
    expect(transfers.length).toBeGreaterThanOrEqual(5);
    expect(transfers.every((t) => t.fromBranch.id === A || t.toBranch.id === A)).toBe(true);
    const first = transfers[transfers.length - 1];
    expect(first).toMatchObject({
      number: `TRF-${CODE}A-${DAY}-0001`,
      status: 'received',
      fromBranch: { id: A, name: `${TAG} A` },
      toBranch: { id: B },
    });
    expect(first.lines[0]).toMatchObject({ name: `${TAG} ${CODE}1`, unit: 'kg', quantity: 1200 });
    expect(branches.some((b) => b.id === B)).toBe(true);
  });

  it('staff of another branch cannot list this branch (403)', async () => {
    expect((await failure(listTransfers(staffB, A))).status).toBe(403);
  });
});
