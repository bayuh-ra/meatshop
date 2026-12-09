// Database queries for cut & prep options. Rules (fees, names, delete checks) live in services/cuts.ts.
import type { Prisma } from '../generated/client';
import { prisma } from '../../lib/db';
import { ACTOR_SELECT } from '../../lib/actor-label';

type Db = Prisma.TransactionClient | typeof prisma;

const ROW = {
  id: true,
  code: true,
  name: true,
  instructions: true,
  feeType: true,
  feeCents: true,
  prepMins: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  createdBy: ACTOR_SELECT,
  updatedBy: ACTOR_SELECT,
  categories: { select: { category: { select: { id: true, name: true, isActive: true } } } },
} as const;

export function findCuts() {
  return prisma.cutOption.findMany({ select: ROW, orderBy: { code: 'asc' } });
}

export function findCutById(id: string, db: Db = prisma) {
  return db.cutOption.findUnique({
    where: { id },
    select: { id: true, name: true, feeType: true, feeCents: true, _count: { select: { orderItems: true } } },
  });
}

/** Another cut with this name, ignoring case. */
export function findCutByName(name: string, exceptId: string | null, db: Db) {
  return db.cutOption.findFirst({
    where: { name: { equals: name, mode: 'insensitive' }, ...(exceptId ? { NOT: { id: exceptId } } : {}) },
    select: { id: true, name: true },
  });
}

/**
 * Of these ids, the ones that are existing top-level categories. They stay locked (FOR SHARE) until the
 * transaction ends, so a category can't be moved under a parent while a cut is being offered on it.
 */
export async function findTopLevelCategoryIds(ids: string[], db: Db): Promise<string[]> {
  const rows = await db.$queryRaw<{ id: string }[]>`SELECT id FROM categories WHERE id = ANY(${ids}::uuid[]) AND parent_id IS NULL FOR SHARE`;
  return rows.map((r) => r.id);
}

export function insertCut(data: Prisma.CutOptionUncheckedCreateInput, db: Db) {
  return db.cutOption.create({ data, select: { id: true, code: true } });
}

export function updateCutRow(id: string, data: Prisma.CutOptionUncheckedUpdateInput, db: Db) {
  return db.cutOption.update({ where: { id }, data, select: { id: true } });
}

/** Replaces the whole "offered on" list. */
export async function setCutCategories(id: string, categoryIds: string[], db: Db) {
  await db.cutOptionCategory.deleteMany({ where: { cutOptionId: id } });
  await db.cutOptionCategory.createMany({ data: categoryIds.map((categoryId) => ({ cutOptionId: id, categoryId })) });
}

/** Queues name checks behind each other until the transaction ends, so two saves can't both pass. */
export function lockCutNames(db: Db) {
  return db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('cut_options'))`;
}

/** Holds the cut row until the transaction ends (delete: count orders then delete; update: fee rule checked against the row it changes). */
export function lockCutRow(id: string, db: Db) {
  return db.$executeRaw`SELECT id FROM cut_options WHERE id = ${id}::uuid FOR UPDATE`;
}

export function deleteCutRow(id: string, db: Db) {
  return db.cutOption.delete({ where: { id }, select: { id: true } });
}
