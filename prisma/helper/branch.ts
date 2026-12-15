// Database queries for branches. Rules (who may do what, plan limit) live in services/branches.ts.
import type { Prisma } from '../generated/client';
import { prisma } from '../../lib/db';

type Db = Prisma.TransactionClient | typeof prisma;

const ROW = {
  id: true,
  code: true,
  name: true,
  type: true,
  phone: true,
  email: true,
  openingHours: true,
  status: true,
  deliveryEnabled: true,
  pickupEnabled: true,
  pickupInstructions: true,
} as const;

export function findBranches() {
  return prisma.branch.findMany({ select: ROW, orderBy: [{ type: 'asc' }, { code: 'asc' }] });
}

export function findBranchById(id: string, db: Db = prisma) {
  return db.branch.findUnique({ where: { id }, select: { id: true, status: true, type: true } });
}

/** Branches that count toward the plan limit (every status except closed). Storage locations don't count. */
export function countOpenBranches(db: Db = prisma) {
  return db.branch.count({ where: { type: 'store', status: { not: 'closed' } } });
}

export async function findLocationCodes(db: Db): Promise<string[]> {
  return (await db.branch.findMany({ where: { code: { startsWith: 'LOC-' } }, select: { code: true } })).map((b) => b.code);
}

/** True when a branch or location still has stock in any batch, expired or not. */
export async function hasStock(branchId: string, db: Db): Promise<boolean> {
  return !!(await db.inventoryBatch.findFirst({ where: { quantity: { gt: 0 }, branchProduct: { branchId } }, select: { id: true } }));
}

/** Transfers not yet received, to or from here. */
export function countOpenTransfers(branchId: string, db: Db): Promise<number> {
  return db.stockTransfer.count({ where: { status: { in: ['requested', 'dispatched'] }, OR: [{ fromBranchId: branchId }, { toBranchId: branchId }] } });
}

/**
 * Makes other transactions that call this with the same key wait until this one ends.
 * Use before "count, then insert" so two saves at once cannot both pass a limit check.
 */
export function lockPlanLimit(key: string, db: Db) {
  return db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'plan_limit:' + key}))`;
}

export function findPlanLimit(key: string, db: Db = prisma) {
  return db.planLimit.findUnique({ where: { key }, select: { value: true } });
}

export function insertBranch(data: Prisma.BranchUncheckedCreateInput, db: Db = prisma) {
  return db.branch.create({ data, select: { id: true } });
}

export function updateBranchRow(id: string, data: Prisma.BranchUncheckedUpdateInput, db: Db = prisma) {
  return db.branch.update({ where: { id }, data, select: { id: true } });
}
