// Public shop catalog: which branch a shopper browses and what is sellable there. Read-only; no login needed.
import {
  findCards, findCategoryIdsWithProducts, findOfferedBranches, findProductDetail, findVisibleCategoryBySlug,
  findVisibleChildren, findVisibleChildrenOf, findVisibleTopCategories, type CardRow,
} from '../prisma/helper/shop';
import { findActiveBanners } from '../prisma/helper/banner';
import { z } from 'zod';
import { shopBranchSchema, type ShopUnit } from '../schema/shop';

export type ShopBranch = { id: string; code: string; name: string };
export type ShopCategory = { id: string; slug: string; name: string };
export type ShopProductCard = {
  id: string; name: string; priceCents: number; unit: ShopUnit; imageUrl: string | null;
  description: string | null;
  size: string | null;
  soldByWeight: boolean;
  weightChoicesG: number[];
  categoryName: string | null;
};
export type ShopProductDetail = ShopProductCard & {
  specialDiscountEligible: boolean;
  images: { url: string; alt: string | null }[];
  cutOptions: { id: string; name: string; feeCents: number; feeType: string }[];
  category: ShopCategory;
};

type CategoryRow = { id: string; slug: string; name: string };
const toCategory = (c: CategoryRow): ShopCategory => ({ id: c.id, slug: c.slug, name: c.name });

function toCard(p: CardRow): ShopProductCard {
  return {
    id: p.id,
    name: p.name,
    priceCents: p.branchProducts[0]?.priceCents ?? 0,
    unit: p.unit,
    imageUrl: p.productImages[0]?.url ?? null,
    description: p.description,
    size: p.size,
    soldByWeight: p.soldByWeight,
    weightChoicesG: p.weightChoicesG,
    categoryName: p.productCategories[0]?.category.name ?? null,
  };
}

export type ShopBanner = { id: string; title: string; subtitle: string | null; color: string; emoji: string | null; href: string | null };

export function listOfferedBranches(): Promise<ShopBranch[]> {
  return findOfferedBranches();
}

/** Active banners for the shopper's branch (that branch's plus all-branch ones), in display order. */
export function listActiveBanners(branchId: string): Promise<ShopBanner[]> {
  return findActiveBanners(branchId);
}

/** Pick from an already-loaded list: the cookie's branch if offered, else the first; null when the list is empty. */
export function pickShopBranch(branches: ShopBranch[], cookieValue: string | undefined): ShopBranch | null {
  const parsed = shopBranchSchema.safeParse({ branchId: cookieValue });
  const picked = parsed.success ? branches.find((b) => b.id === parsed.data.branchId) : undefined;
  return picked ?? branches[0] ?? null;
}

/** The branch from the cookie if it is still offered, else the first offered branch; null when the shop has none. */
export async function resolveShopBranch(cookieValue: string | undefined): Promise<ShopBranch | null> {
  return pickShopBranch(await findOfferedBranches(), cookieValue);
}

/** Top-level visible categories with at least one sellable product here (their own or a visible subcategory's). */
export async function listHomeCategories(branchId: string): Promise<ShopCategory[]> {
  const [tops, withProducts] = await Promise.all([findVisibleTopCategories(), findCategoryIdsWithProducts(branchId)]);
  const childrenWith = new Set<string>();
  if (withProducts.size && tops.length) {
    const children = await findVisibleChildrenOf(tops.map((t) => t.id));
    children.forEach((c) => { if (c.parentId && withProducts.has(c.id)) childrenWith.add(c.parentId); });
  }
  return tops.filter((t) => withProducts.has(t.id) || childrenWith.has(t.id)).map(toCategory);
}

export async function listPopular(branchId: string, limit = 8): Promise<ShopProductCard[]> {
  const rows = await findCards(branchId, {}, { orderBy: [{ lastImportedAt: { sort: 'desc', nulls: 'last' } }, { name: 'asc' }], take: limit });
  return rows.map(toCard);
}

export async function getCategoryPage(branchId: string, slug: string): Promise<{
  category: ShopCategory;
  subcategories: ShopCategory[];
  products: (ShopProductCard & { categoryId: string })[];
} | null> {
  const category = await findVisibleCategoryBySlug(slug);
  if (!category) return null;
  const children = category.parentId ? [] : await findVisibleChildren(category.id);
  const ids = [category.id, ...children.map((c) => c.id)];
  const rows = await findCards(branchId, { productCategories: { some: { categoryId: { in: ids } } } }, { orderBy: [{ name: 'asc' }] });
  const withProducts = await findCategoryIdsWithProducts(branchId);
  return {
    category: toCategory(category),
    subcategories: children.filter((c) => withProducts.has(c.id)).map(toCategory),
    products: rows.map((r) => ({ ...toCard(r), categoryId: r.productCategories[0]?.category.id ?? category.id })),
  };
}

export async function getShopProduct(branchId: string, id: string): Promise<ShopProductDetail | null> {
  if (!z.uuid().safeParse(id).success) return null; // not a uuid → not a product (old demo ids)
  const p = await findProductDetail(branchId, id);
  if (!p) return null;
  const cat = p.productCategories[0]?.category;
  if (!cat) return null;
  return {
    ...toCard(p),
    specialDiscountEligible: p.specialDiscountEligible,
    images: p.productImages.map((i) => ({ url: i.url, alt: i.altText })),
    cutOptions: p.productCutOptions.map((c) => c.cutOption),
    category: toCategory(cat),
  };
}

export async function searchProducts(branchId: string, q: string): Promise<ShopProductCard[]> {
  const term = q.trim();
  if (!term) return [];
  const rows = await findCards(
    branchId,
    { OR: [{ name: { contains: term, mode: 'insensitive' } }, { sku: { contains: term, mode: 'insensitive' } }] },
    { orderBy: [{ name: 'asc' }], take: 50 },
  );
  return rows.map(toCard);
}
