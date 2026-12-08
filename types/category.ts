// Category master data as the admin screen sees it (from GET /api/admin/categories).
/** Lowercase #rrggbb, picked freely in the admin colour picker. */
export type CategoryColor = string;

export type CategoryRow = {
  id: string;
  code: string;
  name: string;
  slug: string;
  parentId: string | null;
  parentName: string | null;
  sortOrder: number;
  /** null for subcategories (they use their parent's colour). */
  color: CategoryColor | null;
  description: string | null;
  imageKey: string | null;
  photoUrl: string | null;
  showInApp: boolean;
  coldChainRequired: boolean;
  childCount: number;
  createdAt: string;
  updatedAt: string;
  createdByName: string | null;
  updatedByName: string | null;
};
