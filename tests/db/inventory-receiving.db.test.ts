// Receiving against a real Postgres (the Neon "test" branch). Fixtures are tagged with STAMP and removed in afterAll.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/db';
import { HttpError } from '../../lib/http';
import type { SessionUser } from '../../lib/auth/session';
import { approveReceiving, getReceiving, listReceivings, receiveStock, rejectReceiving } from '../../services/inventory/receiving';
import { listStockLevels } from '../../services/inventory/levels';
import type { ReceiveInput } from '../../schema/inventory';
import { saveApprovalLimit } from '../../services/inventory/approval-limit';
import { APPROVAL_LIMIT_KEY } from '../../lib/receiving-approval';
import { findShopSetting, saveShopSetting } from '../../prisma/helper/setting';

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
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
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
  await prisma.auditLog.deleteMany({ where: { entity: 'receiving', entityId: { in: ids } } });
  await prisma.receivingLine.deleteMany({ where: { receivingId: { in: ids } } });
  await prisma.receiving.deleteMany({ where: { id: { in: ids } } });
}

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
    expect(rec).toMatchObject({
      status: 'posted',
      branchId: A,
      supplierId: supplier,
      receiptNo: `DR-${STAMP}`,
      receivedById: admin.id,
      note: 'Morning delivery',
    });
    expect(rec.receivedAt.toISOString()).toBe(RECEIVED_AT);
    expect(rec.receivingLines).toHaveLength(2);
    const kgLine = rec.receivingLines.find((l) => l.branchProductId === bellyA)!;
    expect(kgLine).toMatchObject({ quantity: 12500, unitCostCents: 28050, batchCode: 'L1' });
    expect(rec.receivingLines.find((l) => l.branchProductId === pieceA)).toMatchObject({ quantity: 24, unitCostCents: 4500 });

    const batches = await prisma.inventoryBatch.findMany({ where: { receivingLine: { receivingId: r.id } } });
    expect(batches).toHaveLength(2);
    expect(batches.find((b) => b.branchProductId === bellyA)).toMatchObject({
      quantity: 12500,
      initialQuantity: 12500,
      unitCostCents: 28050,
      batchCode: 'L1',
      receivingLineId: kgLine.id,
    });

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

  it('no supplier answers 400 and nothing is saved', async () => {
    const err = await failure(receiveStock(admin, input({ supplierId: '', receiptNo: 'NS', lines: [input().lines[1]] })));
    expect([err.status, err.fields?.supplierId]).toEqual([400, ['Pick a supplier']]);
    expect(await prisma.receiving.count({ where: { receiptNo: 'NS' } })).toBe(0);
  });

  it('an inactive supplier answers 400 and nothing is saved', async () => {
    const before = await prisma.receiving.count({ where: { branchId: A } });
    const err = await failure(receiveStock(admin, input({ supplierId: inactiveSupplier })));
    expect([err.status, err.fields?.supplierId?.length]).toEqual([400, 1]);
    expect(await prisma.receiving.count({ where: { branchId: A } })).toBe(before);
  });

  it('a line whose product is from another branch answers 400 and nothing is saved', async () => {
    const before = [
      await prisma.receiving.count({ where: { branchId: A } }),
      await prisma.inventoryBatch.count({ where: { branchProductId: bellyB } }),
    ];
    const err = await failure(
      receiveStock(
        admin,
        input({ lines: [input().lines[1], { branchProductId: bellyB, quantity: '1', unitCost: '1', expiryDate: addDays(3) }] }),
      ),
    );
    expect(err.status).toBe(400);
    expect([
      await prisma.receiving.count({ where: { branchId: A } }),
      await prisma.inventoryBatch.count({ where: { branchProductId: bellyB } }),
    ]).toEqual(before);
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
    const late = await failure(
      receiveStock(admin, input({ receivedAt: '2026-12-15T17:30:00.000Z', receiptNo: 'Y', lines: [{ ...l, expiryDate: '2026-12-15' }] })),
    );
    expect(late.status).toBe(400);
    expect((await receiveStock(admin, input({ receiptNo: 'Z', lines: [{ ...l, expiryDate: '2026-12-15' }] }))).number).toMatch(
      /-20261215-/,
    );
  });

  it('a branch product that does not exist answers 400', async () => {
    const err = await failure(
      receiveStock(
        admin,
        input({
          lines: [{ branchProductId: '11111111-1111-4111-8111-111111111111', quantity: '1', unitCost: '1', expiryDate: addDays(3) }],
        }),
      ),
    );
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

describe('getReceiving', () => {
  it('gives the product lines with cost, expiry and batch code; another branch gets 403', async () => {
    const { receivings } = await listReceivings(staffA, A);
    const row = receivings.find((r) => r.number === `RCV-${CODE}A-${DAY}-0001`)!;
    const detail = await getReceiving(staffA, row.id);
    expect(detail).toMatchObject({ number: row.number, totalCents: row.totalCents, lineCount: 2 });
    expect(detail.lines.find((l) => l.unit === 'kg')).toMatchObject({
      quantity: 12500,
      unitCostCents: 28050,
      totalCents: 350625,
      batchCode: 'L1',
    });
    expect(detail.lines.find((l) => l.unit === 'piece')).toMatchObject({ quantity: 24, totalCents: 108000 });
    expect(detail.lines.every((l) => /^\d{4}-\d{2}-\d{2}$/.test(l.expiryDate))).toBe(true);
    expect((await failure(getReceiving(staffB, row.id))).status).toBe(403);
  });
});

describe('approval limit', () => {
  // 1 kg at this cost is exactly the default limit of ₱20,000.
  const one = (unitCost: string, receiptNo: string): ReceiveInput =>
    input({ receiptNo, lines: [{ branchProductId: bellyA, quantity: '1', unitCost, expiryDate: addDays(5) }] });
  let saved: unknown = null;

  beforeAll(async () => {
    saved = await findShopSetting(APPROVAL_LIMIT_KEY);
    await saveApprovalLimit(admin, { limit: '20000' });
  });
  afterAll(async () => {
    if (saved === null) await prisma.setting.deleteMany({ where: { key: APPROVAL_LIMIT_KEY, branchId: null } });
    else await saveShopSetting(APPROVAL_LIMIT_KEY, saved as number, admin.id);
  });

  it('a delivery of exactly ₱20,000.00 is posted and adds stock', async () => {
    const r = await receiveStock(staffA, one('20000', 'AP-EQ'));
    expect(r.status).toBe('posted');
    expect(await prisma.inventoryMovement.count({ where: { receivingId: r.id } })).toBe(1);
  });

  it('a delivery of ₱20,000.01 waits: no batches, no movements, on hand unchanged', async () => {
    const before = (await listStockLevels(staffA, A)).find((x) => x.branchProductId === bellyA)!.onHand;
    const r = await receiveStock(staffA, one('20000.01', 'AP-OVER'));
    expect(r.status).toBe('awaiting_approval');
    expect((await prisma.receiving.findUniqueOrThrow({ where: { id: r.id } })).status).toBe('awaiting_approval');
    expect(await prisma.inventoryMovement.count({ where: { receivingId: r.id } })).toBe(0);
    const lineIds = (await prisma.receivingLine.findMany({ where: { receivingId: r.id }, select: { id: true } })).map((l) => l.id);
    expect(lineIds).toHaveLength(1);
    expect(await prisma.inventoryBatch.count({ where: { receivingLineId: { in: lineIds } } })).toBe(0);
    expect((await listStockLevels(staffA, A)).find((x) => x.branchProductId === bellyA)!.onHand).toBe(before);

    await saveApprovalLimit(admin, { limit: '50000' });
    expect((await prisma.receiving.findUniqueOrThrow({ where: { id: r.id } })).status).toBe('awaiting_approval');
    await saveApprovalLimit(admin, { limit: '20000' });
  });
});

describe('approve and reject', () => {
  let saved: unknown = null;
  // Limit 0: every delivery here waits for approval.
  const waiting = async (receiptNo: string) => {
    const r = await receiveStock(staffA, input({ receiptNo }));
    expect(r.status).toBe('awaiting_approval');
    return r.id;
  };
  const batches = (id: string) => prisma.inventoryBatch.count({ where: { receivingLine: { receivingId: id } } });
  const status = async (id: string) => (await prisma.receiving.findUniqueOrThrow({ where: { id } })).status;

  beforeAll(async () => {
    saved = await findShopSetting(APPROVAL_LIMIT_KEY);
    await saveApprovalLimit(admin, { limit: '0' });
  });
  afterAll(async () => {
    if (saved === null) await prisma.setting.deleteMany({ where: { key: APPROVAL_LIMIT_KEY, branchId: null } });
    else await saveShopSetting(APPROVAL_LIMIT_KEY, saved as number, admin.id);
  });

  it('approve posts it: approver set, one batch and one receiving movement per line; a second decision answers 409', async () => {
    const id = await waiting('AP-1');
    expect(await approveReceiving(admin, id)).toEqual({ id, status: 'posted' });
    const row = await prisma.receiving.findUniqueOrThrow({ where: { id } });
    expect([row.status, row.approvedById]).toEqual(['posted', admin.id]);
    expect(await batches(id)).toBe(2);
    expect(await prisma.inventoryMovement.count({ where: { receivingId: id, type: 'receiving', userId: admin.id } })).toBe(2);
    const again = await failure(approveReceiving(admin, id));
    expect([again.status, again.message]).toEqual([409, 'Already approved or rejected']);
    expect((await failure(rejectReceiving(admin, id, { reason: 'Too warm' }))).status).toBe(409);
  });

  it('reject keeps the reason in the audit log and adds no stock; approve afterwards answers 409', async () => {
    const id = await waiting('RJ-1');
    expect(await rejectReceiving(admin, id, { reason: '4 kg short' })).toEqual({ id, status: 'rejected' });
    expect(await status(id)).toBe('rejected');
    expect(await batches(id)).toBe(0);
    const log = await prisma.auditLog.findFirstOrThrow({ where: { entity: 'receiving', entityId: id } });
    expect(log).toMatchObject({ action: 'reject', detail: '4 kg short', userId: admin.id, branchId: A });
    expect((await failure(approveReceiving(admin, id))).status).toBe(409);
  });

  it('two approvals at once: exactly one wins and stock is added once', async () => {
    const id = await waiting('AP-RACE');
    const results = await Promise.allSettled([approveReceiving(admin, id), approveReceiving(admin, id)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await batches(id)).toBe(2);
  });

  it('staff of another branch get 403 on both; an unknown id gets 404', async () => {
    const id = await waiting('AP-B');
    expect((await failure(approveReceiving(staffB, id))).status).toBe(403);
    expect((await failure(rejectReceiving(staffB, id, { reason: 'Too warm' }))).status).toBe(403);
    expect(await status(id)).toBe('awaiting_approval');
    expect((await failure(approveReceiving(admin, '11111111-1111-4111-8111-111111111111'))).status).toBe(404);
  });

  it('list rows carry status, item names and who decided; detail has postedAt or the reject reason', async () => {
    const ok = await waiting('LS-OK');
    const no = await waiting('LS-NO');
    await approveReceiving(admin, ok);
    await rejectReceiving(admin, no, { reason: 'Meat too warm' });
    const { receivings } = await listReceivings(staffA, A);
    const okRow = receivings.find((r) => r.id === ok)!;
    expect(okRow).toMatchObject({ status: 'posted', decidedByName: expect.any(String) });
    expect(okRow.items.map((i) => i.name).sort()).toEqual([`${TAG} ${CODE}1`, `${TAG} ${CODE}2`]);
    expect(okRow.items.find((i) => i.unit === 'kg')!.quantity).toBe(12500);
    expect(receivings.find((r) => r.id === no)!.status).toBe('rejected');

    const posted = await getReceiving(staffA, ok);
    expect([posted.status, posted.rejectReason]).toEqual(['posted', null]);
    expect(Date.parse(posted.postedAt!)).toBeGreaterThan(Date.parse(posted.receivedAt) - 1);
    expect(posted.lines.every((l) => l.receivedDay === DAY.replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3'))).toBe(true);
    const rejected = await getReceiving(staffA, no);
    expect([rejected.status, rejected.rejectReason, rejected.postedAt]).toEqual(['rejected', 'Meat too warm', null]);
  });

  it('awaiting lists every waiting delivery, oldest first, even past the newest 200', async () => {
    const old = (
      await receiveStock(
        admin,
        input({
          branchId: B,
          receiptNo: 'OLD',
          receivedAt: '2026-01-02T02:00:00.000Z',
          lines: [{ branchProductId: bellyB, quantity: '1', unitCost: '1', expiryDate: addDays(5) }],
        }),
      )
    ).id;
    await prisma.receiving.createMany({
      data: Array.from({ length: 200 }, (_, i) => ({
        number: `RCV-${CODE}B-FILL-${i}`,
        branchId: B,
        receiptNo: `F${i}`,
        status: 'posted' as const,
        receivedById: admin.id,
        receivedAt: new Date(),
      })),
    });
    const { receivings, awaiting, limitCents } = await listReceivings(admin, B);
    expect(receivings).toHaveLength(200);
    expect(receivings.some((r) => r.id === old)).toBe(false);
    expect(awaiting.map((r) => r.id)).toEqual([old]);
    expect(limitCents).toBe(0);
  });

  it('an approve that starts while a count is being started waits for it, then answers 409', async () => {
    const id = await waiting('AP-RACE-COUNT');
    let countId = '';
    // Holds the count-start lock like startCount does, and commits a new count only after approve has begun.
    const starting = prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`count:${A}`}))`;
      countId = (
        await tx.physicalCount.create({
          data: { branchId: A, countedById: admin.id, status: 'in_progress', startedAt: new Date() },
          select: { id: true },
        })
      ).id;
      await new Promise((r) => setTimeout(r, 1500));
    });
    await new Promise((r) => setTimeout(r, 300));
    try {
      const err = await failure(approveReceiving(admin, id));
      expect(err.status).toBe(409);
      expect(await batches(id)).toBe(0);
    } finally {
      await starting;
      await prisma.physicalCount.delete({ where: { id: countId } });
      if ((await status(id)) === 'awaiting_approval') await rejectReceiving(admin, id, { reason: 'Test clean-up' });
    }
  });

  it('a count in progress blocks approve but not reject', async () => {
    const id = await waiting('AP-COUNT');
    const count = await prisma.physicalCount.create({
      data: { branchId: A, countedById: admin.id, status: 'in_progress', startedAt: new Date() },
      select: { id: true },
    });
    try {
      const err = await failure(approveReceiving(admin, id));
      expect([err.status, err.message]).toEqual([409, 'Finish the physical count first.']);
      expect(await batches(id)).toBe(0);
      expect((await rejectReceiving(admin, id, { reason: 'Counting now' })).status).toBe('rejected');
    } finally {
      await prisma.physicalCount.delete({ where: { id: count.id } });
    }
  });
});
