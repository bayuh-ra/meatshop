// Receiving against a real Postgres (the Neon "test" branch). Fixtures are tagged with STAMP and removed in afterAll.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/db';
import { HttpError } from '../../lib/http';
import type { SessionUser } from '../../lib/auth/session';
import { listReceivings, receiveStock } from '../../services/inventory/receiving';
import { listStockLevels } from '../../services/inventory/levels';
import type { ReceiveInput } from '../../schema/inventory';

const STAMP = Date.now().toString();
const TAG = `ZZ rcv ${STAMP}`;
const CODE = `RC${STAMP.slice(-6)}`;
let admin: SessionUser;
let staffA: SessionUser;
let staffB: SessionUser;
let A: string;
let B: string;
let bellyA: string; // kg product at A
let pieceA: string; // piece product at A
let bellyB: string; // kg product at B
let supplier: string;
let inactiveSupplier: string;

const addDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const RECEIVED_AT = '2026-12-15T02:30:00.000Z'; // 10:30 Manila on 2026-12-15
const DAY = '20261215';

async function failure(p: Promise<unknown>): Promise<HttpError> {
  const err = await p.then(() => null, (e: unknown) => e);
  expect(err).toBeInstanceOf(HttpError);
  return err as HttpError;
}

const input = (over: Partial<ReceiveInput> = {}): ReceiveInput => ({
  branchId: A,
  supplierId: supplier,
  receiptNo: `DR-${STAMP}`,
  receivedAt: RECEIVED_AT,
  note: 'Morning delivery',
  lines: [
    { branchProductId: bellyA, quantity: '12.5', unitCost: '280.50', expiryDate: addDays(5), batchCode: 'L1' },
    { branchProductId: pieceA, quantity: '24', unitCost: '45', expiryDate: addDays(30) },
  ],
  ...over,
});

async function cleanReceivings() {
  const bps = [bellyA, pieceA, bellyB];
  const ids = (await prisma.receiving.findMany({ where: { branchId: { in: [A, B] } }, select: { id: true } })).map((r) => r.id);
  await prisma.inventoryMovement.deleteMany({ where: { branchProductId: { in: bps } } });
  await prisma.inventoryBatch.deleteMany({ where: { branchProductId: { in: bps } } });
  await prisma.receivingLine.deleteMany({ where: { receivingId: { in: ids } } });
  await prisma.receiving.deleteMany({ where: { id: { in: ids } } });
}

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
  const product = (sku: string, unit: 'kg' | 'piece', branches: string[]) =>
    prisma.product.create({
      data: {
        sku, name: `${TAG} ${sku}`, posName: `${TAG} ${sku}`, unit, soldByWeight: unit === 'kg', storage: 'fresh', specialDiscountEligible: false, isActive: true,
        branchProducts: { create: branches.map((branchId) => ({ branchId, priceCents: 30000, isAvailable: true, reorderPoint: 0 })) },
      },
      select: { id: true, branchProducts: { select: { id: true, branchId: true } } },
    });
  const belly = await product(`${CODE}1`, 'kg', [A, B]);
  const piece = await product(`${CODE}2`, 'piece', [A]);
  bellyA = belly.branchProducts.find((b) => b.branchId === A)!.id;
  bellyB = belly.branchProducts.find((b) => b.branchId === B)!.id;
  pieceA = piece.branchProducts[0].id;
  supplier = (await prisma.supplier.create({ data: { name: `${TAG} Supplier`, status: 'active' }, select: { id: true } })).id;
  inactiveSupplier = (await prisma.supplier.create({ data: { name: `${TAG} Old supplier`, status: 'inactive' }, select: { id: true } })).id;
});

afterAll(async () => {
  await cleanReceivings();
  await prisma.branchProduct.deleteMany({ where: { branchId: { in: [A, B] } } });
  await prisma.product.deleteMany({ where: { sku: { startsWith: CODE } } });
  await prisma.supplier.deleteMany({ where: { id: { in: [supplier, inactiveSupplier] } } });
  await prisma.branch.deleteMany({ where: { id: { in: [A, B] } } });
  await prisma.$disconnect();
});

describe('receiveStock', () => {
  it('posts 2 lines: receiving posted, 2 lines, 2 batches, 2 receiving movements', async () => {
    const r = await receiveStock(admin, input());
    expect(r.number).toBe(`RCV-${CODE}A-${DAY}-0001`);

    const rec = await prisma.receiving.findUniqueOrThrow({ where: { id: r.id }, include: { receivingLines: true } });
    expect(rec).toMatchObject({ status: 'posted', branchId: A, supplierId: supplier, receiptNo: `DR-${STAMP}`, receivedById: admin.id, note: 'Morning delivery' });
    expect(rec.receivedAt.toISOString()).toBe(RECEIVED_AT);
    expect(rec.receivingLines).toHaveLength(2);
    const kgLine = rec.receivingLines.find((l) => l.branchProductId === bellyA)!;
    expect(kgLine).toMatchObject({ quantity: 12500, unitCostCents: 28050, batchCode: 'L1' });
    expect(rec.receivingLines.find((l) => l.branchProductId === pieceA)).toMatchObject({ quantity: 24, unitCostCents: 4500 });

    const batches = await prisma.inventoryBatch.findMany({ where: { receivingLine: { receivingId: r.id } } });
    expect(batches).toHaveLength(2);
    expect(batches.find((b) => b.branchProductId === bellyA)).toMatchObject({ quantity: 12500, initialQuantity: 12500, unitCostCents: 28050, batchCode: 'L1', receivingLineId: kgLine.id });

    const mv = await prisma.inventoryMovement.findMany({ where: { receivingId: r.id } });
    expect(mv).toHaveLength(2);
    expect(mv.every((m) => m.type === 'receiving' && m.userId === admin.id && m.quantity > 0)).toBe(true);
    expect(mv.map((m) => m.quantity).sort((a, b) => a - b)).toEqual([24, 12500]);
  });

  it('on hand goes up', async () => {
    const rows = await listStockLevels(admin, A);
    expect(rows.find((x) => x.branchProductId === bellyA)?.onHand).toBe(12500);
    expect(rows.find((x) => x.branchProductId === pieceA)?.onHand).toBe(24);
  });

  it('the next receiving the same Manila day gets -0002', async () => {
    const r = await receiveStock(staffA, input({ receiptNo: 'DR-2', lines: [input().lines[1]] }));
    expect(r.number).toBe(`RCV-${CODE}A-${DAY}-0002`);
  });

  it('two saves at once get different numbers', async () => {
    const [x, y] = await Promise.all([
      receiveStock(admin, input({ receiptNo: 'P1', lines: [input().lines[1]] })),
      receiveStock(admin, input({ receiptNo: 'P2', lines: [input().lines[1]] })),
    ]);
    expect(new Set([x.number, y.number]).size).toBe(2);
    expect([x.number, y.number].sort()).toEqual([`RCV-${CODE}A-${DAY}-0003`, `RCV-${CODE}A-${DAY}-0004`]);
  });

  it('a late-evening Manila time numbers by the Manila date', async () => {
    // 2026-12-15 17:30Z = 2026-12-16 01:30 Manila
    const r = await receiveStock(admin, input({ receivedAt: '2026-12-15T17:30:00.000Z', receiptNo: 'L', lines: [input().lines[1]] }));
    expect(r.number).toBe(`RCV-${CODE}A-20261216-0001`);
  });

  it('supplier is optional', async () => {
    const r = await receiveStock(admin, input({ supplierId: undefined, receiptNo: 'NS', lines: [input().lines[1]] }));
    expect((await prisma.receiving.findUniqueOrThrow({ where: { id: r.id } })).supplierId).toBeNull();
  });

  it('an inactive supplier answers 400 and nothing is saved', async () => {
    const before = await prisma.receiving.count({ where: { branchId: A } });
    const err = await failure(receiveStock(admin, input({ supplierId: inactiveSupplier })));
    expect([err.status, err.fields?.supplierId?.length]).toEqual([400, 1]);
    expect(await prisma.receiving.count({ where: { branchId: A } })).toBe(before);
  });

  it('a line whose product is from another branch answers 400 and nothing is saved', async () => {
    const before = [await prisma.receiving.count({ where: { branchId: A } }), await prisma.inventoryBatch.count({ where: { branchProductId: bellyB } })];
    const err = await failure(receiveStock(admin, input({ lines: [input().lines[1], { branchProductId: bellyB, quantity: '1', unitCost: '1', expiryDate: addDays(3) }] })));
    expect(err.status).toBe(400);
    expect([await prisma.receiving.count({ where: { branchId: A } }), await prisma.inventoryBatch.count({ where: { branchProductId: bellyB } })]).toEqual(before);
  });

  it('a bad quantity for the unit (2.5 pieces; 0.0004 kg) answers 400 on that line', async () => {
    const l = input().lines;
    expect((await failure(receiveStock(admin, input({ lines: [{ ...l[1], quantity: '2.5' }] })))).status).toBe(400);
    const err = await failure(receiveStock(admin, input({ lines: [{ ...l[0], quantity: '0.0004' }] })));
    expect(err.fields?.['lines.0.quantity']).toBeTruthy();
  });

  it('branch staff of another branch get 403 and nothing is saved', async () => {
    const before = await prisma.receiving.count({ where: { branchId: A } });
    expect((await failure(receiveStock(staffB, input()))).status).toBe(403);
    expect((await failure(listReceivings(staffB, A))).status).toBe(403);
    expect(await prisma.receiving.count({ where: { branchId: A } })).toBe(before);
  });

  it('an expiry date before the Manila date received answers 400 on that line; the received date itself is fine', async () => {
    const l = input().lines[1];
    const err = await failure(receiveStock(admin, input({ receiptNo: 'X', lines: [l, { ...l, expiryDate: '2026-12-14' }] })));
    expect([err.status, err.fields?.['lines.1.expiryDate']]).toEqual([400, ['Expiry date is in the past']]);
    // 17:30Z on the 15th is already the 16th in Manila, so an expiry of the 15th is past.
    const late = await failure(receiveStock(admin, input({ receivedAt: '2026-12-15T17:30:00.000Z', receiptNo: 'Y', lines: [{ ...l, expiryDate: '2026-12-15' }] })));
    expect(late.status).toBe(400);
    expect((await receiveStock(admin, input({ receiptNo: 'Z', lines: [{ ...l, expiryDate: '2026-12-15' }] }))).number).toMatch(/-20261215-/);
  });

  it('a branch product that does not exist answers 400', async () => {
    const err = await failure(receiveStock(admin, input({ lines: [{ branchProductId: '11111111-1111-4111-8111-111111111111', quantity: '1', unitCost: '1', expiryDate: addDays(3) }] })));
    expect(err.status).toBe(400);
  });
});

describe('listReceivings', () => {
  it('lists newest first with supplier, receipt no, line count and total cost', async () => {
    const { receivings, suppliers } = await listReceivings(staffA, A);
    const first = receivings.find((r) => r.number === `RCV-${CODE}A-${DAY}-0001`)!;
    // 12.5 kg x 280.50 = 3506.25 ; 24 x 45 = 1080 -> 458625 cents
    expect(first).toMatchObject({ supplierName: `${TAG} Supplier`, receiptNo: `DR-${STAMP}`, lineCount: 2, totalCents: 350625 + 108000 });
    expect(receivings.map((r) => r.receivedAt)).toEqual([...receivings.map((r) => r.receivedAt)].sort().reverse());
    expect(suppliers.map((s) => s.name)).toContain(`${TAG} Supplier`);
    expect(suppliers.map((s) => s.name)).not.toContain(`${TAG} Old supplier`);
  });
});
