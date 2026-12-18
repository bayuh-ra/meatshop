// iBS import: preview (nothing saved) and confirm (one transaction). Rules are in lib/ibs/plan-import.ts, used by the screen too.
// It only adds: an item whose code is already in the webapp is never changed. Writes are grouped, so the number of
// queries is the same for 10 items or 1,000 (each one takes about 0.1 s from the shop).
import type { SessionUser } from '../lib/auth/session';
import { actorLabel } from '../lib/actor-label';
import { prisma } from '../lib/db';
import { HttpError } from '../lib/http';
import { fileHash, parseIbsItems, type IbsItem } from '../lib/ibs/parse-items';
import { MAX_NAME, checkRow, guessCategory, guessStorage, parsePrice, peso, titleCase, type ShopCategory } from '../lib/ibs/plan-import';
import {
  findActiveBranchIds,
  findCategoryIds,
  findLastImport,
  findProductSkus,
  insertImport,
  insertProductCategories,
  insertProducts,
  lockProductImport,
} from '../prisma/helper/product';
import type { ImportRowInput } from '../schema/product';
import type { ImportPreview, ImportResult } from '../types/product';
import { forbidden, invalid } from './access/shared';
import { findOrCreateTopCategories } from './categories';
import { addBranchRows, addLocationRows, assertWithinLimit, noActiveBranch } from './product-rows';

export type UploadedFile = { name: string; bytes: Uint8Array };

const key = (code: string) => code.toLowerCase();

export async function previewImport(file: UploadedFile): Promise<ImportPreview> {
  const { items, errors } = parseIbsItems(file.bytes);
  const [skus, last] = await Promise.all([findProductSkus(), findLastImport()]);
  const have = new Set(skus.map(key));
  const fresh = items.filter((i) => !have.has(key(i.code)));
  return {
    fileName: file.name,
    fileHash: fileHash(file.bytes),
    rows: fresh.map((i) => ({
      code: i.code,
      posName: i.posName,
      name: titleCase(i.posName).slice(0, MAX_NAME),
      price: i.priceCents === null ? i.priceText : (i.priceCents / 100).toFixed(2),
      unit: i.unit,
      storage: guessStorage(i.posClass),
      category: guessCategory(i.posClass, i.posName, i.priceCents),
      inactiveInIbs: !i.active,
    })),
    alreadyInApp: items.length - fresh.length,
    errors,
    lastImport: last ? { at: last.importedAt.toISOString(), byLabel: actorLabel(last.importedBy) } : null,
  };
}

type Ready = { item: IbsItem; row: ImportRowInput; unit: 'kg' | 'piece'; priceCents: number; active: boolean };

/** Checks each row as the screen does (the request can't be trusted) and joins it to its line in the file. */
function readyRows(items: IbsItem[], rows: ImportRowInput[]): Ready[] {
  const byCode = new Map(items.map((i) => [key(i.code), i]));
  return rows.map((row) => {
    const item = byCode.get(key(row.code));
    if (!item) throw invalid('rows', `${row.code} is not in this file. Load the file again.`);
    const { problems, active } = checkRow(row, !item.active);
    const price = parsePrice(row.price);
    if (problems.length || !row.unit || 'problem' in price) throw invalid('rows', `${item.code}: ${problems[0]}`);
    return { item, row, unit: row.unit, priceCents: price.cents, active };
  });
}

export async function confirmImport(
  actor: SessionUser,
  file: UploadedFile,
  expectedHash: string,
  rows: ImportRowInput[],
  { canCreateCategories }: { canCreateCategories: boolean },
): Promise<ImportResult> {
  const hash = fileHash(file.bytes);
  if (hash !== expectedHash) throw new HttpError(409, 'FILE_CHANGED', 'This file differs from the one on screen. Choose the file again.');
  const { items, errors } = parseIbsItems(file.bytes);
  const ready = readyRows(items, rows);

  return prisma.$transaction(
    async (tx) => {
      await lockProductImport(tx);
      const have = new Set((await findProductSkus(tx)).map(key));
      const fresh = ready.filter((r) => !have.has(key(r.item.code)));
      const alreadyInApp = items.filter((i) => have.has(key(i.code))).length;
      const branchIds = await findActiveBranchIds(tx);
      if (!branchIds.length) throw noActiveBranch();
      await assertWithinLimit(fresh.length, tx);

      // Categories: picked ones must still exist; the shop's own are created when first used.
      const picked = [...new Set(fresh.flatMap((r) => r.row.categoryId ?? []))];
      const existing = new Set(await findCategoryIds(picked, tx));
      const orphans = fresh.filter((r) => r.row.categoryId && !existing.has(r.row.categoryId)).map((r) => r.row.name.trim());
      if (orphans.length) {
        const names = orphans.length > 3 ? `${orphans.slice(0, 3).join(', ')} and ${orphans.length - 3} more` : orphans.join(', ');
        throw invalid('rows', `The category picked for ${names} was deleted. Pick another one.`);
      }
      const wanted = new Map<ShopCategory, boolean>();
      for (const { row } of fresh) {
        if (!row.categoryId && row.newCategoryName) wanted.set(row.newCategoryName, (wanted.get(row.newCategoryName) ?? false) || row.storage !== 'shelf');
      }
      if (wanted.size && !canCreateCategories) throw forbidden("You can't create categories");
      const newIds = wanted.size
        ? await findOrCreateTopCategories(actor, [...wanted].map(([name, coldChainRequired]) => ({ name, coldChainRequired })), tx)
        : new Map<ShopCategory, string>();

      const now = new Date();
      const idOf = await insertProducts(
        fresh.map(({ item, row, unit, priceCents, active }) => ({
          sku: item.code,
          name: row.name.trim(),
          posName: item.posName,
          posTaxCode: item.taxCode,
          barcode: item.barcode,
          unit,
          soldByWeight: unit === 'kg',
          weightChoicesG: [],
          basePriceCents: priceCents,
          storage: row.storage,
          specialDiscountEligible: item.seniorDiscount,
          isActive: active,
          createdById: actor.id,
          updatedById: actor.id,
          lastImportedAt: now,
        })),
        tx,
      );
      await insertProductCategories(
        fresh.flatMap(({ item, row }) => {
          const categoryId = row.categoryId ?? (row.newCategoryName ? newIds.get(row.newCategoryName) : undefined);
          return categoryId ? [{ productId: idOf.get(item.code)!, categoryId }] : [];
        }),
        tx,
      );
      await addBranchRows(
        fresh.flatMap(({ item, priceCents }) => branchIds.map((branchId) => ({ productId: idOf.get(item.code)!, branchId, priceCents, reorderPoint: item.reorder }))),
        actor.id,
        tx,
      );
      await addLocationRows([...idOf.values()], actor.id, tx);

      const notImported = items.length - alreadyInApp - fresh.length;
      const { id } = await insertImport(
        {
          fileName: file.name, fileHash: hash, created: fresh.length, updated: 0, unchanged: alreadyInApp, skipped: notImported,
          errors: errors.length, wentOffline: 0, importedById: actor.id,
        },
        tx,
      );
      return {
        importId: id,
        created: fresh.length,
        inactive: fresh.filter((r) => !r.active).length,
        alreadyInApp,
        notImported,
        changeInIbs: fresh
          .filter((r) => r.priceCents !== r.item.priceCents || r.unit !== r.item.unit)
          .map((r) => ({ code: r.item.code, posName: r.item.posName, price: peso(r.priceCents), unit: r.unit === 'kg' ? ('Kilo' as const) : ('PC' as const) })),
      };
    },
    { timeout: 60_000, maxWait: 10_000 },
  );
}

/** When the last import ran and who ran it, for the Products screen header. */
export async function getLastImport(): Promise<{ at: string; byLabel: string | null } | null> {
  const last = await findLastImport();
  return last ? { at: last.importedAt.toISOString(), byLabel: actorLabel(last.importedBy) } : null;
}
