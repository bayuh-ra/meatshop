// Products screen: list, add, edit, photos and the per-branch online switch. The webapp owns products; iBS only prints receipts.
// Prices are changed in services/pricing.ts; the iBS import is in services/product-import.ts.
import type { SessionUser } from '../lib/auth/session';
import { actorLabel } from '../lib/actor-label';
import { prisma } from '../lib/db';
import { HttpError } from '../lib/http';
import { nextItemCode } from '../lib/item-code';
import { manilaToday } from '../lib/manila-date';
import { PLACEHOLDER_MAX_CENTS } from '../lib/ibs/plan-import';
import { branchWhere, canAccessBranch } from '../lib/rbac/branch';
import { catalogPhotoUrl, deleteCatalogPhoto } from '../lib/storage';
import {
  countPhotos,
  deletePhotoRow,
  deleteProductRows,
  findActiveBranchIds,
  findActiveBranches,
  findBranchProduct,
  findBranchProducts,
  findCategory,
  findOfferedCutIds,
  findPhoto,
  findProductForDelete,
  findProductForEdit,
  findProductSkus,
  findProductsForList,
  insertPhoto,
  insertProductCategories,
  insertProducts,
  lockProduct,
  lockProductForDelete,
  lockProductImport,
  lockProducts,
  recordProductDelete,
  setAvailability,
  setAvailabilityMany,
  setPhotoOrder,
  setProductCategory,
  setProductCutOptions,
  setProductOffline,
  setRestockLevel,
  updateProductRow,
} from '../prisma/helper/product';
import { findBranchPrice, recordPriceChanges, updatePriceIfUnchanged } from '../prisma/helper/pricing';
import { toCountedUnits } from '../schema/inventory';
import { MIN_ABOVE_CHOICE, type CreateProductInput, type UpdateProductInput } from '../schema/product';
import type { OnlineManyResult, ProductDetailRow, ProductRow } from '../types/product';
import { invalid } from './access/shared';
import { onHand } from './inventory/stock';
import { addBranchRows, addLocationRows, assertWithinLimit, noActiveBranch } from './product-rows';

export const MAX_PHOTOS = 4;
const GONE = () => new HttpError(404, 'NOT_FOUND', 'This product was not found. Refresh the page.');
const otherBranch = () => new HttpError(403, 'FORBIDDEN', 'You can only change your own branch');
const notSellable = (message: string) => new HttpError(409, 'NOT_SELLABLE', message);

export async function listProducts(actor: SessionUser): Promise<ProductRow[]> {
  return (await findProductsForList(branchWhere(actor))).map(({ costPriceCents, ...r }) => {
    void costPriceCents; // only on the product's own page (types/product.ts)
    return toProductRow(r);
  });
}

/** The open branches a new product is sold at, for the Add product form. */
export function listSellingBranches(actor: SessionUser): Promise<{ id: string; name: string }[]> {
  return findActiveBranches(branchWhere(actor).branchId);
}

/** One product, or null when it does not exist. `seeCost` is false for people who can't manage products. */
export async function getProduct(actor: SessionUser, id: string, seeCost: boolean): Promise<ProductDetailRow | null> {
  const [row] = await findProductsForList(branchWhere(actor), id);
  if (!row) return null;
  return { ...toProductRow(row), costPriceCents: seeCost ? row.costPriceCents : null };
}

type ListedProduct = Awaited<ReturnType<typeof findProductsForList>>[number];

function toProductRow({ productCategories, productCutOptions, productImages, branchProducts, createdBy, updatedBy, createdAt, updatedAt, lastImportedAt, ...p }: Omit<ListedProduct, 'costPriceCents'>): ProductRow {
  const today = manilaToday();
  return {
    ...p,
    categoryId: productCategories[0]?.category.id ?? null,
    categoryName: productCategories[0]?.category.name ?? null,
    cutOptionIds: productCutOptions.map((c) => c.cutOptionId),
    photos: productImages,
    branches: branchProducts.map((b) => ({ branchId: b.branchId, branchName: b.branch.name, priceCents: b.priceCents, isAvailable: b.isAvailable, reorderPoint: b.reorderPoint, onHand: onHand(b.inventoryBatches, today) })),
    lastImportedAt: lastImportedAt?.toISOString() ?? null,
    createdAt: createdAt.toISOString(),
    createdByName: actorLabel(createdBy),
    updatedAt: updatedAt.toISOString(),
    updatedByName: actorLabel(updatedBy),
  };
}

/**
 * Adds one product with the next free item code: active, with a price at every open branch (the base price unless the branch has
 * its own) and a stock row at every location. Staff then type it into iBS.
 */
export async function createProduct(actor: SessionUser, input: CreateProductInput): Promise<{ id: string; sku: string }> {
  if (input.branches.some((b) => !canAccessBranch(actor, b.branchId))) throw otherBranch();
  return prisma.$transaction(
    async (tx) => {
      await lockProductImport(tx);
      const sku = nextItemCode(await findProductSkus(tx)); // after the lock, so two saves never get the same one
      if (!(await findCategory(input.categoryId, tx))) throw invalid('categoryId', 'This category was deleted. Refresh the page.');
      const branchIds = await findActiveBranchIds(tx);
      if (!branchIds.length) throw noActiveBranch();
      if (input.branches.some((b) => !branchIds.includes(b.branchId))) throw invalid('branches', 'A branch was closed. Refresh the page.');
      await assertWithinLimit(1, tx);

      const { categoryId, price, costPrice, barcode, description, size, branches, ...fields } = input;
      const at = new Map(branches.map((b) => [b.branchId, b]));
      const ids = await insertProducts(
        [{
          ...fields,
          sku,
          barcode: barcode ?? null,
          description: description ?? null,
          size: size ?? null,
          soldByWeight: input.unit === 'kg',
          basePriceCents: price,
          costPriceCents: costPrice,
          isActive: true,
          createdById: actor.id,
          updatedById: actor.id,
        }],
        tx,
      );
      const id = ids.get(sku)!;
      await insertProductCategories([{ productId: id, categoryId }], tx);
      await addBranchRows(
        branchIds.map((branchId) => {
          const b = at.get(branchId);
          return { productId: id, branchId, priceCents: b?.price ?? price, reorderPoint: b?.reorderPoint ?? 0, isAvailable: b?.online ?? false };
        }),
        actor.id,
        tx,
      );
      await addLocationRows([id], actor.id, tx);
      return { id, sku };
    },
    { timeout: 20_000, maxWait: 10_000 },
  );
}

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/** Saves changed branch prices (with history, as Price Lists does) and restock levels. */
async function updateBranches(actor: SessionUser, productId: string, unit: ProductRow['unit'], branches: NonNullable<UpdateProductInput['branches']>, tx: Tx): Promise<void> {
  const prices = [];
  for (const b of branches) {
    if (b.restockLevel !== undefined) {
      let level = 0;
      try {
        if (b.restockLevel.trim()) level = toCountedUnits(unit, b.restockLevel);
      } catch (err) {
        throw invalid('branches', (err as Error).message);
      }
      if (!(await setRestockLevel(productId, b.branchId, level, actor.id, tx))) throw GONE();
    }
    if (b.price !== undefined && b.price !== b.oldCents) {
      const row = await findBranchPrice(productId, b.branchId, tx);
      if (!row) throw GONE();
      if (!(await updatePriceIfUnchanged(row.id, b.oldCents, b.price, actor.id, tx))) throw new HttpError(409, 'PRICE_CHANGED', 'Someone changed this price. Refresh the page.');
      prices.push({ branchProductId: row.id, branchId: b.branchId, oldCents: b.oldCents, newCents: b.price });
    }
  }
  await recordPriceChanges(tx, actor.id, prices);
}

export async function updateProduct(actor: SessionUser, id: string, input: UpdateProductInput): Promise<{ id: string }> {
  if (input.branches?.some((b) => !canAccessBranch(actor, b.branchId))) throw otherBranch();
  return prisma.$transaction(async (tx) => {
    await lockProduct(id, tx);
    const cur = await findProductForEdit(id, tx);
    if (!cur) throw GONE();

    const weightField = (['weightChoicesG', 'minWeightG', 'estWeightG'] as const).find((k) => input[k] !== undefined);
    if (!cur.soldByWeight && weightField) throw invalid(weightField, 'Only for products sold per kilo');
    if (input.weightChoicesG !== undefined || input.minWeightG !== undefined) {
      const min = input.minWeightG !== undefined ? input.minWeightG : cur.minWeightG;
      if (min !== null && (input.weightChoicesG ?? cur.weightChoicesG).some((g) => g < min)) throw invalid('minWeightG', MIN_ABOVE_CHOICE);
    }

    const categoryId = input.categoryId ?? cur.categoryId;
    if (input.categoryId !== undefined || input.cutOptionIds !== undefined) {
      const category = categoryId ? await findCategory(categoryId, tx) : null;
      if (input.categoryId !== undefined && !category) throw invalid('categoryId', 'This category was deleted. Refresh the page.');
      if (input.categoryId !== undefined) await setProductCategory(id, input.categoryId, tx);
      if (input.cutOptionIds !== undefined) {
        const wanted = [...new Set(input.cutOptionIds)];
        const offered = category ? await findOfferedCutIds(category.parentId ?? category.id, wanted, tx) : [];
        if (offered.length !== wanted.length) throw invalid('cutOptionIds', 'Cut not offered on this category');
        await setProductCutOptions(id, wanted, tx);
      }
    }

    // An inactive product can't be sold anywhere. Switching it back on leaves it offline.
    if (input.isActive === false) await setProductOffline(id, actor.id, tx);

    if (input.branches?.length) await updateBranches(actor, id, cur.unit, input.branches, tx);

    const { posName, barcode, posTaxCode, specialDiscountEligible, isActive, name, description, size, storage, weightChoicesG, minWeightG, estWeightG, basePrice, costPrice } = input;
    const fields = Object.fromEntries(
      Object.entries({
        posName, barcode, posTaxCode, specialDiscountEligible, isActive, name, description, size, storage, weightChoicesG, minWeightG, estWeightG,
        basePriceCents: basePrice, costPriceCents: costPrice,
      }).filter(
        ([, v]) => v !== undefined,
      ),
    );
    return updateProductRow(id, { ...fields, updatedById: actor.id }, tx);
  });
}

const USED_AS = {
  orders: ['order', 'orders'],
  deliveries: ['delivery', 'deliveries'],
  movements: ['stock movement', 'stock movements'],
  transfers: ['transfer', 'transfers'],
  counts: ['physical count', 'physical counts'],
  discounts: ['discount', 'discounts'],
} as const;

/** "1 delivery and 4 stock movements"; '' when the product was never used. */
function usedText(used: Record<keyof typeof USED_AS, number>): string {
  const parts = (Object.keys(USED_AS) as (keyof typeof USED_AS)[]).filter((k) => used[k] > 0).map((k) => `${used[k]} ${USED_AS[k][used[k] === 1 ? 0 : 1]}`);
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : (parts[0] ?? '');
}

/** Deletes a product that was never used, which frees its item code. One with history is refused: sales and stock records need it. */
export async function deleteProduct(actor: SessionUser, id: string): Promise<{ id: string }> {
  const photoKeys = await prisma.$transaction(
    async (tx) => {
      await lockProductForDelete(id, tx);
      const found = await findProductForDelete(id, tx);
      if (!found) throw GONE();
      const { photoKeys, used, ...p } = found;
      const history = usedText(used);
      if (history) throw new HttpError(409, 'IN_USE', `${p.name} has ${history}, so it can't be deleted. Switch it to Inactive instead.`);
      await recordProductDelete(actor.id, p, tx);
      await deleteProductRows(id, tx);
      return photoKeys;
    },
    { timeout: 20_000, maxWait: 10_000 },
  );
  // The rows are gone first, so a failed file delete only leaves an unused file.
  await Promise.allSettled(photoKeys.map((key) => deleteCatalogPhoto(key)));
  return { id };
}

type Sellable = { priceCents: number; product: { isActive: boolean; _count: { productCategories: number } } };
/** Why a product can't be shown to shoppers; null when it can. */
function whyNotSellable(row: Sellable): string | null {
  if (!row.product.isActive) return 'This product is inactive';
  if (row.priceCents <= PLACEHOLDER_MAX_CENTS) return 'Set a real price in Price Lists first';
  if (row.product._count.productCategories === 0) return 'Pick a category first';
  return null;
}

export async function setOnline(actor: SessionUser, productId: string, branchId: string, online: boolean): Promise<void> {
  if (!canAccessBranch(actor, branchId)) throw new HttpError(403, 'FORBIDDEN', 'You can only change your own branch');
  return prisma.$transaction(async (tx) => {
    await lockProduct(productId, tx); // or it could go online just as someone makes it inactive
    const row = await findBranchProduct(productId, branchId, tx);
    if (!row) throw GONE();
    const reason = online ? whyNotSellable(row) : null;
    if (reason) throw notSellable(reason);
    await setAvailability(productId, branchId, online, actor.id, tx);
  });
}

/** Shows or hides many products at one branch. The ones that can't be sold are skipped and named, the rest are saved. */
export async function setOnlineMany(actor: SessionUser, branchId: string, ids: string[], online: boolean): Promise<OnlineManyResult> {
  if (!canAccessBranch(actor, branchId)) throw otherBranch();
  return prisma.$transaction(async (tx) => {
    await lockProducts(ids, tx);
    const rows = (await findBranchProducts(ids, branchId, tx)).filter((r) => r.isAvailable !== online);
    const skipped = online ? rows.flatMap((r) => { const reason = whyNotSellable(r); return reason ? [{ name: r.product.name, reason }] : []; }) : [];
    const change = rows.filter((r) => !online || !whyNotSellable(r)).map((r) => r.productId);
    if (change.length) await setAvailabilityMany(change, branchId, online, actor.id, tx);
    return { changed: change.length, skipped };
  });
}

export function addPhoto(_actor: SessionUser, productId: string, storageKey: string): Promise<{ id: string }> {
  return prisma.$transaction(async (tx) => {
    const n = await countPhotos(productId, tx);
    if (n >= MAX_PHOTOS) throw invalid('photos', 'Up to 4 photos');
    return insertPhoto({ productId, storageKey, url: catalogPhotoUrl(storageKey)!, sortOrder: n }, tx);
  });
}

export async function removePhoto(_actor: SessionUser, productId: string, photoId: string): Promise<void> {
  const key = await prisma.$transaction(async (tx) => {
    const photo = await findPhoto(photoId, tx);
    if (!photo || photo.productId !== productId) throw new HttpError(404, 'NOT_FOUND', 'Photo not found');
    await deletePhotoRow(photoId, tx);
    return photo.storageKey;
  });
  // The row is gone first, so a failed file delete only leaves an unused file.
  try {
    await deleteCatalogPhoto(key);
  } catch {
    /* unused file left in the bucket */
  }
}

export function reorderPhotos(_actor: SessionUser, productId: string, ids: string[]): Promise<void> {
  return prisma.$transaction(async (tx) => {
    const matched = await setPhotoOrder(productId, ids, tx);
    if (matched !== ids.length) throw new HttpError(404, 'NOT_FOUND', 'A photo was removed. Refresh the page.');
  });
}
