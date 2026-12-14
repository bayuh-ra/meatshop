import type { RowError } from '../lib/ibs/parse-items';
import type { ClassMap, FieldChange, ProductUnit, StorageType } from '../lib/ibs/plan-import';

export type { ClassMap, FieldChange, ProductUnit, StorageType, RowError };

export const STORAGE_TYPES = ['fresh', 'frozen', 'shelf'] as const;

export type PreviewItem = { sku: string; posName: string; posClass: string; unit: ProductUnit; priceCents: number };

export type ImportPreview = {
  fileName: string;
  fileHash: string;
  create: PreviewItem[];
  update: { sku: string; posName: string; changes: FieldChange[] }[];
  unchanged: number;
  /** Existing products that get (offline) rows for branches opened since the last import. */
  missingBranchRows: number;
  skipped: PreviewItem[];
  errors: RowError[];
  goOffline: { sku: string; posName: string; reason: 'price_zero' | 'inactive' }[];
  warnings: { sku: string; message: string }[];
  notInFile: { sku: string; posName: string }[];
  unmappedClasses: string[];
  classes: { posClass: string; itemCount: number; map: ClassMap | null }[];
  lastImport: { at: string; byLabel: string | null } | null;
};

export type ImportResult = {
  importId: string;
  created: number;
  updated: number;
  unchanged: number;
  skipped: number;
  errors: number;
  wentOffline: number;
};

export type ProductBranchRow = { branchId: string; branchName: string; priceCents: number; isAvailable: boolean };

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
  photos: { id: string; url: string; sortOrder: number }[];
  branches: ProductBranchRow[];
  lastImportedAt: string | null;
  updatedByName: string | null;
};
