// What the Products list shows: search, category, "Needs a look" card, order and branch. Kept in the page address. No React here.
import type { CategoryRow } from '@/types/category';
import type { ProductRow } from '@/types/product';

export const LOOKS = ['out', 'low', 'hidden', 'override', 'nophoto'] as const;
export const SORTS = ['category', 'stock', 'price'] as const;
export type Look = (typeof LOOKS)[number];
export type Sort = (typeof SORTS)[number];
/** `categoryId` is 'all', 'none' (no category) or a category; `branchId` '' means the first branch. */
export type ProductFilter = { q: string; categoryId: string; look: Look | null; sort: Sort; branchId: string };
export const NO_FILTER: ProductFilter = { q: '', categoryId: 'all', look: null, sort: 'category', branchId: '' };

/** The filter as a query string, '' when nothing is picked. */
export function filterQuery(f: ProductFilter): string {
  const sp = new URLSearchParams();
  if (f.q.trim()) sp.set('q', f.q);
  if (f.categoryId !== 'all') sp.set('category', f.categoryId);
  if (f.look) sp.set('look', f.look);
  if (f.sort !== 'category') sp.set('sort', f.sort);
  if (f.branchId) sp.set('branch', f.branchId);
  return sp.size ? `?${sp}` : '';
}

export function filterFrom(sp: Pick<URLSearchParams, 'get'>): ProductFilter {
  return {
    q: sp.get('q') ?? '',
    categoryId: sp.get('category') ?? 'all',
    look: LOOKS.find((k) => k === sp.get('look')) ?? null,
    sort: SORTS.find((k) => k === sp.get('sort')) ?? 'category',
    branchId: sp.get('branch') ?? '',
  };
}

export type Group = { id: string; name: string };
export const NO_GROUP: Group = { id: 'none', name: 'No category' };

/** One product with its numbers at the picked branch; `at` is missing when that branch doesn't sell it. */
export type ListRow = {
  product: ProductRow;
  at: ProductRow['branches'][number] | undefined;
  group: Group;
  stock: 'ok' | 'low' | 'out';
  /** The branch has its own price. Products without a base price have nothing to differ from. */
  override: boolean;
};

export const topGroups = (categories: CategoryRow[]): Group[] =>
  categories.filter((c) => !c.parentId).sort((a, b) => a.sortOrder - b.sortOrder).map(({ id, name }) => ({ id, name }));

export function toRows(products: ProductRow[], categories: CategoryRow[], branchId: string): ListRow[] {
  const groups = new Map(topGroups(categories).map((g) => [g.id, g]));
  const topOf = new Map(categories.map((c) => [c.id, c.parentId ?? c.id]));
  return products.map((product) => {
    const at = product.branches.find((b) => b.branchId === branchId);
    return {
      product,
      at,
      group: groups.get(topOf.get(product.categoryId ?? '') ?? '') ?? NO_GROUP,
      stock: !at || at.onHand <= 0 ? 'out' : at.onHand <= at.reorderPoint ? 'low' : 'ok',
      override: !!at && product.basePriceCents !== null && at.priceCents !== product.basePriceCents,
    };
  });
}

export function hasLook(r: ListRow, look: Look): boolean {
  if (look === 'hidden') return !r.at?.isAvailable;
  if (look === 'override') return r.override;
  if (look === 'nophoto') return r.product.photos.length === 0;
  return r.stock === look;
}

/** How far stock is above the restock level; per-kilo stock counts in kilos, so it can be compared with pieces. */
const spare = ({ product, at }: ListRow) => (at ? (at.onHand - at.reorderPoint) / (product.unit === 'kg' ? 1000 : 1) : 0);

export function filterRows(rows: ListRow[], f: ProductFilter, categories: CategoryRow[]): ListRow[] {
  const q = f.q.trim().toLowerCase();
  const order = new Map([...topGroups(categories), NO_GROUP].map((g, i) => [g.id, i]));
  return rows
    .filter((r) => {
      const p = r.product;
      if (q && !`${p.name} ${p.posName} ${p.sku} ${p.barcode ?? ''}`.toLowerCase().includes(q)) return false;
      // A sub-category can be in the address too; it shows only its own products.
      if (f.categoryId !== 'all' && r.group.id !== f.categoryId && p.categoryId !== f.categoryId) return false;
      return !f.look || hasLook(r, f.look);
    })
    .sort((a, b) => {
      const by =
        f.sort === 'stock' ? spare(a) - spare(b) : f.sort === 'price' ? (a.at?.priceCents ?? 0) - (b.at?.priceCents ?? 0) : order.get(a.group.id)! - order.get(b.group.id)!;
      return by || a.product.name.localeCompare(b.product.name);
    });
}
