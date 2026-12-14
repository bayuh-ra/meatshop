// iBS POS → website product import. Read-only towards iBS: the shop uploads an export, we preview, then confirm.
// iBS owns POS name, price, unit, active, senior/PWD flag, tax code and barcode. Category and storage come from
// the class map on create only; the display name is set once from the POS name and then belongs to the website.
import type { SessionUser } from '../lib/auth/session';
import { actorLabel } from '../lib/actor-label';
import { prisma } from '../lib/db';
import { findOrCreateTopCategory } from './categories';
import { HttpError } from '../lib/http';
import { fileHash, parseIbsItems, type IbsItem } from '../lib/ibs/parse-items';
import { planImport, titleCase, type ClassMap, type ExistingProduct, type ImportPlan } from '../lib/ibs/plan-import';
import {
  countProducts,
  createBranchRows,
  findActiveBranchIds,
  findCategoryIds,
  findClassMaps,
  findExistingForImport,
  findLastImport,
  findProductLimit,
  insertImport,
  insertProduct,
  lockProductImport,
  setProductCategory,
  setProductOffline,
  updateBranchPrices,
  updateProductRow,
  upsertClassMaps,
} from '../prisma/helper/product';
import type { ImportPreview, ImportResult, PreviewItem } from '../types/product';
import { invalid } from './access/shared';

export type UploadedFile = { name: string; bytes: Uint8Array };

const preview = (i: IbsItem): PreviewItem => ({ sku: i.code, posName: i.posName, posClass: i.posClass, unit: i.unit, priceCents: i.priceCents });

function classesOf(items: IbsItem[], maps: ClassMap[]): ImportPreview['classes'] {
  const count = new Map<string, number>();
  for (const i of items) count.set(i.posClass, (count.get(i.posClass) ?? 0) + 1);
  const mapOf = new Map(maps.map((m) => [m.posClass, m]));
  return [...count.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([posClass, itemCount]) => ({ posClass, itemCount, map: mapOf.get(posClass) ?? null }));
}

export async function previewImport(_actor: SessionUser, file: UploadedFile): Promise<ImportPreview> {
  const { items, errors } = parseIbsItems(file.bytes);
  const [existing, maps, last, branchIds] = await Promise.all([findExistingForImport(), findClassMaps(), findLastImport(), findActiveBranchIds(prisma)]);
  const plan = planImport(items, errors, existing, maps);
  // Existing products that a newly opened branch has no row for yet (confirm adds them, offline).
  const skippedCodes = new Set(plan.skipped.map((i) => i.code));
  const bySku = new Map(existing.map((p) => [p.sku, p]));
  const missingBranchRows = items.filter((it) => {
    const cur = bySku.get(it.code);
    return cur && !skippedCodes.has(it.code) && branchIds.some((b) => !cur.branchIds.includes(b));
  }).length;
  const nameOf = new Map(existing.map((p) => [p.id, p.posName]));
  const itemOf = new Map(items.map((i) => [i.code, i]));
  return {
    fileName: file.name,
    fileHash: fileHash(file.bytes),
    create: plan.create.map(preview),
    update: plan.update.map((u) => ({ sku: u.item.code, posName: u.item.posName, changes: u.changes })),
    unchanged: plan.unchanged,
    missingBranchRows,
    skipped: plan.skipped.map(preview),
    errors: plan.errors,
    goOffline: plan.goOffline.map((g) => ({ sku: g.sku, posName: itemOf.get(g.sku)?.posName ?? g.sku, reason: g.reason })),
    warnings: plan.warnings,
    notInFile: plan.notInFile.map((n) => ({ sku: n.sku, posName: nameOf.get(n.id) ?? n.sku })),
    unmappedClasses: plan.unmappedClasses,
    classes: classesOf(items, maps),
    lastImport: last ? { at: last.importedAt.toISOString(), byLabel: actorLabel(last.importedBy) } : null,
  };
}

export async function saveClassMaps(
  actor: SessionUser,
  input: ClassMap[],
  { canCreateCategories }: { canCreateCategories: boolean },
): Promise<{ created: number }> {
  // Rows that ask for a new category (no category picked, not skipped), grouped by name so they share one.
  const wantsNew = (m: ClassMap) => !m.skip && !m.categoryId && !!m.newCategoryName?.trim();
  const groups = new Map<string, { name: string; coldChain: boolean }>();
  for (const m of input.filter(wantsNew)) {
    const name = m.newCategoryName!.trim();
    const g = groups.get(name.toLowerCase());
    groups.set(name.toLowerCase(), { name: g?.name ?? name, coldChain: (g?.coldChain ?? false) || m.storage !== 'shelf' });
  }
  if (groups.size && !canCreateCategories) throw new HttpError(403, 'FORBIDDEN', "You can't create categories");

  return prisma.$transaction(async (tx) => {
    const idOf = new Map<string, string>();
    let created = 0;
    for (const [key, g] of groups) {
      const r = await findOrCreateTopCategory(actor, g.name, g.coldChain, tx);
      idOf.set(key, r.id);
      if (r.created) created++;
    }
    const maps: ClassMap[] = input.map(({ newCategoryName, ...m }) =>
      wantsNew({ ...m, newCategoryName }) ? { ...m, categoryId: idOf.get(newCategoryName!.trim().toLowerCase())! } : m,
    );
    const wanted = [...new Set(maps.flatMap((m) => (!m.skip && m.categoryId ? [m.categoryId] : [])))];
    const found = await findCategoryIds(wanted, tx);
    if (found.length !== wanted.length) throw invalid('maps', 'A picked category was deleted. Refresh the page.');
    await upsertClassMaps(maps, tx);
    return { created };
  });
}

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

async function assertWithinLimit(newCount: number, tx: Tx): Promise<void> {
  if (!newCount) return;
  const max = await findProductLimit(tx);
  if (max === null) return;
  const have = await countProducts(tx);
  if (have + newCount > max) {
    const fit = Math.max(0, max - have);
    throw new HttpError(409, 'PLAN_LIMIT', `Plan limit reached: ${max} products. ${fit} of ${newCount} new items fit.`);
  }
}

async function apply(actor: SessionUser, plan: ImportPlan, items: IbsItem[], existing: ExistingProduct[], maps: ClassMap[], tx: Tx) {
  const now = new Date();
  const branchIds = await findActiveBranchIds(tx);
  const mapOf = new Map(maps.map((m) => [m.posClass, m]));
  const branchRows = (productId: string, it: IbsItem) =>
    branchIds.map((branchId) => ({ productId, branchId, priceCents: it.priceCents, isAvailable: false, reorderPoint: it.reorder, updatedById: actor.id }));

  for (const it of plan.create) {
    const map = mapOf.get(it.posClass)!;
    const { id } = await insertProduct(
      {
        sku: it.code,
        name: titleCase(it.posName),
        posName: it.posName,
        posTaxCode: it.taxCode,
        barcode: it.barcode,
        unit: it.unit,
        soldByWeight: it.unit === 'kg',
        weightChoicesG: [],
        storage: map.storage!,
        specialDiscountEligible: it.seniorDiscount,
        isActive: it.active,
        createdById: actor.id,
        updatedById: actor.id,
        lastImportedAt: now,
      },
      tx,
    );
    await setProductCategory(id, map.categoryId!, tx);
    await createBranchRows(branchRows(id, it), tx);
  }

  for (const u of plan.update) {
    const it = u.item;
    await updateProductRow(
      u.id,
      {
        posName: it.posName,
        posTaxCode: it.taxCode,
        barcode: it.barcode,
        unit: it.unit,
        soldByWeight: it.unit === 'kg',
        specialDiscountEligible: it.seniorDiscount,
        isActive: it.active,
        updatedById: actor.id,
        lastImportedAt: now,
        ...(u.unitChanged ? { weightChoicesG: [], minWeightG: null, estWeightG: null } : {}),
      },
      tx,
    );
    if (u.changes.some((c) => c.field === 'price')) await updateBranchPrices(u.id, it.priceCents, actor.id, tx);
  }

  // Branches opened since the last import get their (offline) rows for every existing product.
  const bySku = new Map(existing.map((p) => [p.sku, p]));
  const skipped = new Set(plan.skipped.map((i) => i.code));
  const missing = items.flatMap((it) => {
    const cur = bySku.get(it.code);
    return cur && !skipped.has(it.code) ? branchRows(cur.id, it) : [];
  });
  await createBranchRows(missing, tx);

  for (const g of plan.goOffline) await setProductOffline(g.id, actor.id, tx);
}

export async function confirmImport(actor: SessionUser, file: UploadedFile, expectedHash: string): Promise<ImportResult> {
  const hash = fileHash(file.bytes);
  if (hash !== expectedHash) {
    throw new HttpError(409, 'FILE_CHANGED', 'This file differs from the one you previewed. Preview it again.');
  }
  const { items, errors } = parseIbsItems(file.bytes);

  return prisma.$transaction(async (tx) => {
    await lockProductImport(tx);
    const [existing, maps] = await Promise.all([findExistingForImport(tx), findClassMaps(tx)]);
    const plan = planImport(items, errors, existing, maps);
    if (plan.unmappedClasses.length) {
      throw new HttpError(409, 'UNMAPPED', `Map these iBS classes first: ${plan.unmappedClasses.join(', ')}`);
    }
    await assertWithinLimit(plan.create.length, tx);
    await apply(actor, plan, items, existing, maps, tx);

    const result = {
      created: plan.create.length,
      updated: plan.update.length,
      unchanged: plan.unchanged,
      skipped: plan.skipped.length,
      errors: plan.errors.length,
      wentOffline: plan.goOffline.length,
    };
    const { id } = await insertImport({ fileName: file.name, fileHash: hash, ...result, importedById: actor.id }, tx);
    return { importId: id, ...result };
  }, { timeout: 60_000 });
}

/** When the last import ran and who ran it, for the Products screen header. */
export async function getLastImport(): Promise<{ at: string; byLabel: string | null } | null> {
  const last = await findLastImport();
  return last ? { at: last.importedAt.toISOString(), byLabel: actorLabel(last.importedBy) } : null;
}
