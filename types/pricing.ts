import type { ProductUnit } from './product';

export const BULK_DIRECTIONS = ['raise', 'lower'] as const;
export const BULK_MODES = ['percent', 'peso'] as const;
export const BULK_ROUNDING = ['none', 'peso'] as const;

export type BulkDirection = (typeof BULK_DIRECTIONS)[number];
export type BulkMode = (typeof BULK_MODES)[number];
export type BulkRounding = (typeof BULK_ROUNDING)[number];

export type PriceBranch = { id: string; name: string };

export type PriceRow = {
  productId: string;
  sku: string;
  name: string;
  categoryId: string | null;
  categoryName: string | null;
  isActive: boolean;
  unit: ProductUnit;
  /** Keyed by branch id; only branches the user can see. */
  prices: Record<string, { branchProductId: string; priceCents: number }>;
};

export type PriceGrid = { branches: PriceBranch[]; rows: PriceRow[] };

/** One row of a bulk change preview. `error` blocks saving (e.g. the new price is below ₱0.01). */
export type BulkLine = {
  branchProductId: string;
  productId: string;
  sku: string;
  name: string;
  branchId: string;
  branchName: string;
  oldCents: number;
  newCents: number;
  error: string | null;
};

/** One row of the changed-prices list (an audit_logs price_change row). */
export type PriceChange = {
  id: string;
  at: string;
  productId: string | null;
  sku: string | null;
  productName: string | null;
  branchId: string | null;
  branchName: string | null;
  /** null when the price was first set (a new product from the iBS import). */
  oldCents: number | null;
  newCents: number | null;
  byName: string | null;
};
