// Products screen: list, website-only edits, photos and the per-branch online switch.
// iBS-owned fields are never edited here (schema/product.ts refuses them); see services/product-import.ts.
import type { SessionUser } from '../lib/auth/session';
import { actorLabel } from '../lib/actor-label';
import { prisma } from '../lib/db';
import { HttpError } from '../lib/http';
import { branchWhere, canAccessBranch } from '../lib/rbac/branch';
import { catalogPhotoUrl, deleteCatalogPhoto } from '../lib/storage';
import {
  countPhotos,
  deletePhotoRow,
  findBranchProduct,
  findCategory,
  findOfferedCutIds,
  findPhoto,
  findProductForEdit,
  findProductsForList,
  insertPhoto,
  setAvailability,
  setPhotoOrder,
  setProductCategory,
  setProductCutOptions,
  updateProductRow,
} from '../prisma/helper/product';
import type { UpdateProductInput } from '../schema/product';
import type { ProductRow } from '../types/product';
import { invalid } from './access/shared';

export const MAX_PHOTOS = 4;
const GONE = () => new HttpError(404, 'NOT_FOUND', 'This product was not found. Refresh the page.');
const notSellable = (message: string) => new HttpError(409, 'NOT_SELLABLE', message);

export async function listProducts(actor: SessionUser): Promise<ProductRow[]> {
  const rows = await findProductsForList(branchWhere(actor));
  return rows.map(({ productCategories, productCutOptions, productImages, branchProducts, updatedBy, lastImportedAt, ...p }) => ({
    ...p,
    categoryId: productCategories[0]?.category.id ?? null,
    categoryName: productCategories[0]?.category.name ?? null,
    cutOptionIds: productCutOptions.map((c) => c.cutOptionId),
    photos: productImages,
    branches: branchProducts.map((b) => ({ branchId: b.branchId, branchName: b.branch.name, priceCents: b.priceCents, isAvailable: b.isAvailable })),
    lastImportedAt: lastImportedAt?.toISOString() ?? null,
    updatedByName: actorLabel(updatedBy),
  }));
}

export function updateProduct(actor: SessionUser, id: string, input: UpdateProductInput): Promise<{ id: string }> {
  return prisma.$transaction(async (tx) => {
    const cur = await findProductForEdit(id, tx);
    if (!cur) throw GONE();

    if (!cur.soldByWeight && (input.weightChoicesG !== undefined || input.minWeightG !== undefined)) {
      const field = input.weightChoicesG !== undefined ? 'weightChoicesG' : 'minWeightG';
      throw invalid(field, 'Only for products sold by weight');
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

    const { name, description, size, storage, weightChoicesG, minWeightG } = input;
    const fields = Object.fromEntries(
      Object.entries({ name, description, size, storage, weightChoicesG, minWeightG }).filter(([, v]) => v !== undefined),
    );
    return updateProductRow(id, { ...fields, updatedById: actor.id }, tx);
  });
}

export async function setOnline(actor: SessionUser, productId: string, branchId: string, online: boolean): Promise<void> {
  if (!canAccessBranch(actor, branchId)) throw new HttpError(403, 'FORBIDDEN', 'You can only change your own branch');
  return prisma.$transaction(async (tx) => {
    const row = await findBranchProduct(productId, branchId, tx);
    if (!row) throw GONE();
    if (online) {
      if (!row.product.isActive) throw notSellable('Inactive in iBS');
      if (row.priceCents <= 0) throw notSellable('Price is ₱0');
      if (row.product._count.productCategories === 0) throw notSellable('Pick a category first');
    }
    await setAvailability(productId, branchId, online, actor.id, tx);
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
