import type { RowError } from '../lib/ibs/parse-items';
import type { ImportUnit, ProductUnit, ShopCategory, StorageType } from '../lib/ibs/plan-import';

export type { ProductUnit, StorageType, RowError };

export const STORAGE_TYPES = ['fresh', 'frozen', 'shelf'] as const;

/** One new item in an iBS file, with the app's guesses. Staff can change all but the code and receipt name. */
export type ImportRow = {
  code: string;
  /** The name iBS prints on receipts. */
  posName: string;
  name: string;
  /** Pesos as text; a bad price is shown as the file has it. */
  price: string;
  unit: ImportUnit | null;
  storage: StorageType;
  category: ShopCategory | null;
  inactiveInIbs: boolean;
};

export type ImportPreview = {
  fileName: string;
  fileHash: string;
  rows: ImportRow[];
  /** Items skipped because their code is already in the webapp. */
  alreadyInApp: number;
  errors: RowError[];
  lastImport: { at: string; byLabel: string | null } | null;
};

export type ImportResult = {
  importId: string;
  created: number;
  inactive: number;
  alreadyInApp: number;
  /** New items that were unticked. */
  notImported: number;
  /** Items whose price or unit was changed on screen, so staff can type it into iBS too. */
  changeInIbs: { code: string; posName: string; price: string; unit: 'Kilo' | 'PC' }[];
};

/** `reorderPoint` and `onHand` (expired stock left out) are base units (grams when unit = kg). */
export type ProductBranchRow = { branchId: string; branchName: string; priceCents: number; isAvailable: boolean; reorderPoint: number; onHand: number };

/** What showing or hiding many products did. */
export type OnlineManyResult = { changed: number; skipped: { name: string; reason: string }[] };

export type ProductRow = {
  id: string;
  sku: string;
  name: string;
  posName: string;
  posTaxCode: string | null;
  unit: ProductUnit;
  soldByWeight: boolean;
  isActive: boolean;
  specialDiscountEligible: boolean;
  barcode: string | null;
  description: string | null;
  size: string | null;
  storage: StorageType;
  categoryId: string | null;
  categoryName: string | null;
  cutOptionIds: string[];
  weightChoicesG: number[];
  minWeightG: number | null;
  estWeightG: number | null;
  /** null on products added before this field. */
  basePriceCents: number | null;
  photos: { id: string; url: string; sortOrder: number }[];
  branches: ProductBranchRow[];
  lastImportedAt: string | null;
  createdAt: string;
  createdByName: string | null;
  updatedAt: string;
  updatedByName: string | null;
};

/** One product's page. The cost is left out of the list, which branch staff can read too. */
export type ProductDetailRow = ProductRow & { costPriceCents: number | null };
