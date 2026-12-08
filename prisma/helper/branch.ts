// Database queries for branches. Rules (who may do what, plan limit) live in services/branches.ts.
import type { Prisma } from '../generated/client';
import { prisma } from '../../lib/db';

type Db = Prisma.TransactionClient | typeof prisma;

const ROW = {
  id: true,
  code: true,
  name: true,
  phone: true,
  email: true,
  openingHours: true,
  status: true,
  deliveryEnabled: true,
  pickupEnabled: true,
  pickupInstructions: true,
} as const;

export function findBranches() {
  return prisma.branch.findMany({ select: ROW, orderBy: [{ code: 'asc' }] });
}

export function findBranchById(id: string, db: Db = prisma) {
  return db.branch.findUnique({ where: { id }, select: { id: true, status: true } });
}

/** Branches that count toward the plan limit (every status except closed). */
export function countOpenBranches(db: Db = prisma) {
  return db.branch.count({ where: { status: { not: 'closed' } } });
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
