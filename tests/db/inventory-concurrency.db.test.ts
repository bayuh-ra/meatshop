// Lock order under real concurrency (the Neon "test" branch): a receiving and a physical count completion that touch
// the same two products at once must both finish, or the loser must get 409 CONFLICT — never a 500.
// The receiving lists the products in the opposite order to the count's lock order (branchProductId order).
// Fixtures are tagged with STAMP and removed in afterAll.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/db';
import { withApi } from '../../lib/http';
import type { SessionUser } from '../../lib/auth/session';
import { completeCount, startCount } from '../../services/inventory/physical-counts';
import { receiveStock } from '../../services/inventory/receiving';
import { addStock } from '../../services/inventory/stock';
import { manilaToday } from '../../lib/manila-date';
import { testSupplierId } from './test-supplier';

const STAMP = Date.now().toString();
const TAG = `ZZ lock ${STAMP}`;
const CODE = `LK${STAMP.slice(-6)}`;
const ROUNDS = 12;
let admin: SessionUser;
let A: string;
let lo: string; // the smaller branchProductId
let hi: string; // the larger branchProductId

const addDays = (n: number) => new Date(new Date(`${manilaToday()}T00:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Runs a service call the way a route does (withApi) and returns the HTTP status. */
async function statusOf(run: () => Promise<unknown>): Promise<number> {
  const res = await withApi(async () => Response.json(await run()))(new Request('http://localhost/x'), {});
  return res.status;
}

beforeAll(async () => {
  const u = await prisma.user.findFirstOrThrow({ where: { userType: 'super_admin' }, select: { id: true, email: true, roleId: true } });
  admin = { id: u.id, email: u.email, userType: 'admin', status: 'active', roleId: u.roleId, branchId: null, roleScope: 'all_branches' };
  A = (
    await prisma.branch.create({
      data: { code: `${CODE}A`, name: `${TAG} A`, phone: '09170000000', status: 'paused', deliveryEnabled: false, pickupEnabled: false },
      select: { id: true },
    })
  ).id;
  const product = (sku: string) =>
    prisma.product.create({
      data: {
        sku,
        name: `${TAG} ${sku}`,
        posName: `${TAG} ${sku}`,
        unit: 'piece',
        soldByWeight: false,
        storage: 'fresh',
        specialDiscountEligible: false,
        isActive: true,
        branchProducts: { create: [{ branchId: A, priceCents: 30000, isAvailable: true, reorderPoint: 0 }] },
      },
      select: { branchProducts: { select: { id: true } } },
    });
  const ids = [(await product(`${CODE}1`)).branchProducts[0].id, (await product(`${CODE}2`)).branchProducts[0].id].sort();
  [lo, hi] = ids;
  for (const id of ids) {
    await prisma.$transaction((tx) =>
      addStock(tx, {
        branchProductId: id,
        quantity: 1000,
        expiryDate: addDays(30),
        type: 'adjustment',
        reason: 'fixture',
        userId: admin.id,
      }),
    );
  }
}, 60_000);

afterAll(async () => {
  const bps = [lo, hi];
  const receivings = (await prisma.receiving.findMany({ where: { branchId: A }, select: { id: true } })).map((r) => r.id);
  await prisma.physicalCount.deleteMany({ where: { branchId: A } }); // lines cascade
  await prisma.inventoryMovement.deleteMany({ where: { branchProductId: { in: bps } } });
  await prisma.inventoryBatch.deleteMany({ where: { branchProductId: { in: bps } } });
  await prisma.receivingLine.deleteMany({ where: { receivingId: { in: receivings } } });
  await prisma.receiving.deleteMany({ where: { id: { in: receivings } } });
  await prisma.branchProduct.deleteMany({ where: { branchId: A } });
  await prisma.product.deleteMany({ where: { sku: { startsWith: CODE } } });
  await prisma.branch.deleteMany({ where: { id: A } });
  await prisma.$disconnect();
});

describe('a long delivery', () => {
  it('saves 40 lines, which takes longer than the default 5 seconds on a slow link', async () => {
    const lines = Array.from({ length: 40 }, (_, i) => ({
      branchProductId: i % 2 ? hi : lo,
      quantity: '1',
      unitCost: '10',
      expiryDate: addDays(40 + i),
    }));
    const { id } = await receiveStock(admin, {
      branchId: A,
      supplierId: await testSupplierId(),
      receiptNo: `DR-${STAMP}-long`,
      receivedAt: new Date().toISOString(),
      lines,
    });
    expect(await prisma.receivingLine.count({ where: { receivingId: id } })).toBe(40);
  }, 70_000);
});

describe('receiving vs count completion on the same products', () => {
  it('never answers 500: both finish, or the loser gets 409', async () => {
    const supplierId = await testSupplierId();
    const statuses: number[] = [];
    for (let i = 0; i < ROUNDS; i++) {
      // A leftover in-progress count (its completion lost with 409) blocks the next start; clear it.
      await prisma.physicalCount.deleteMany({ where: { branchId: A, status: 'in_progress' } });
      const { id } = await startCount(admin, A);
      const lines = await prisma.physicalCountLine.findMany({
        where: { physicalCountId: id },
        select: { branchProductId: true, expectedQty: true },
      });
      const counted = lines.map((l) => ({ branchProductId: l.branchProductId, counted: String(l.expectedQty - 1) }));
      const results = await Promise.all([
        statusOf(() => completeCount(admin, id, counted)),
        sleep(i * 25).then(() =>
          statusOf(() =>
            receiveStock(admin, {
              branchId: A,
              supplierId,
              receiptNo: `DR-${STAMP}-${i}`,
              receivedAt: new Date().toISOString(),
              // Opposite to the lock order: hi first.
              lines: [
                { branchProductId: hi, quantity: '5', unitCost: '10', expiryDate: addDays(20) },
                { branchProductId: lo, quantity: '5', unitCost: '10', expiryDate: addDays(20) },
              ],
            }),
          ),
        ),
      ]);
      statuses.push(...results);
    }
    console.info(
      `statuses: ${statuses.filter((s) => s === 200).length}×200, ${statuses.filter((s) => s === 409).length}×409, ${statuses.filter((s) => s !== 200 && s !== 409).length}×other`,
    );
    expect(statuses.filter((s) => s !== 200 && s !== 409)).toEqual([]);
  }, 300_000);
});
