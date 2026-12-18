// Category master data as the admin screen sees it (from GET /api/admin/categories).
export type CategoryRow = {
  id: string;
  code: string;
  name: string;
  slug: string;
  parentId: string | null;
  parentName: string | null;
  sortOrder: number;
  description: string | null;
  showInApp: boolean;
  coldChainRequired: boolean;
  childCount: number;
  createdAt: string;
  updatedAt: string;
  /** "Role · Name" (lib/actor-label.ts); null when the user was deleted. */
  createdByName: string | null;
  updatedByName: string | null;
};
