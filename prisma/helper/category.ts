// Database queries for categories. Rules (sort numbering, parents, delete checks) live in services/categories.ts.
import type { Prisma } from '../generated/client';
import { prisma } from '../../lib/db';
import { ACTOR_SELECT } from '../../lib/actor-label';

type Db = Prisma.TransactionClient | typeof prisma;

const ROW = {
  id: true,
  code: true,
  name: true,
  slug: true,
  parentId: true,
  sortOrder: true,
  description: true,
  isActive: true,
  coldChainRequired: true,
  createdAt: true,
  updatedAt: true,
  parent: { select: { name: true } },
  createdBy: ACTOR_SELECT,
  updatedBy: ACTOR_SELECT,
  _count: { select: { children: true } },
} as const;

export function findCategories() {
  return prisma.category.findMany({
    select: ROW,
    orderBy: [{ parentId: { sort: 'asc', nulls: 'first' } }, { sortOrder: 'asc' }],
  });
}

export function findCategoryById(id: string, db: Db = prisma) {
  return db.category.findUnique({
    where: { id },
    select: {
      id: true,
      parentId: true,
      name: true,
      imageKey: true,
      sortOrder: true,
      _count: { select: { children: true, productCategories: true, specialDiscountProgramCategories: true, cutOptionCategories: true } },
    },
  });
}

/** One group: the top-level categories (parentId null) or one parent's subcategories, in order. */
export function findSiblings(parentId: string | null, db: Db) {
  return db.category.findMany({ where: { parentId }, select: { id: true, sortOrder: true }, orderBy: { sortOrder: 'asc' } });
}

export function findSiblingByName(parentId: string | null, name: string, db: Db) {
  return db.category.findFirst({ where: { parentId, name: { equals: name, mode: 'insensitive' } }, select: { id: true } });
}

export async function slugExists(slug: string, db: Db): Promise<boolean> {
  return (await db.category.count({ where: { slug } })) > 0;
}

/** Every slug that starts with one of these (to number new ones). */
export async function findSlugsStartingWith(bases: string[], db: Db): Promise<string[]> {
  const rows = await db.category.findMany({ where: { OR: bases.map((b) => ({ slug: { startsWith: b } })) }, select: { slug: true } });
  return rows.map((r) => r.slug);
}

export function findTopCategoryNames(db: Db) {
  return db.category.findMany({ where: { parentId: null }, select: { id: true, name: true } });
}

export function insertCategories(data: Prisma.CategoryCreateManyInput[], db: Db) {
  return db.category.createManyAndReturn({ data, select: { id: true, name: true } });
}

export function insertCategory(data: Prisma.CategoryUncheckedCreateInput, db: Db) {
  return db.category.create({ data, select: { id: true, code: true } });
}

export function updateCategoryRow(id: string, data: Prisma.CategoryUncheckedUpdateInput, db: Db) {
  return db.category.update({ where: { id }, data, select: { id: true } });
}

export function setSortOrder(id: string, sortOrder: number, db: Db) {
  return db.category.update({ where: { id }, data: { sortOrder }, select: { id: true } });
}

export function deleteCategoryRow(id: string, db: Db) {
  return db.category.delete({ where: { id }, select: { id: true } });
}

/** Queues sort-changing writes on one group behind each other until the transaction ends. */
/** Holds the category row until the transaction ends (a parent change counts its cuts with nothing in between). */
export function lockCategoryRow(id: string, db: Db) {
  return db.$executeRaw`SELECT id FROM categories WHERE id = ${id}::uuid FOR UPDATE`;
}

export function lockGroup(parentId: string | null, db: Db) {
  return db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'categories:' + (parentId ?? 'root')}))`;
}
