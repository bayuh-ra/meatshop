// Cut & prep options as the admin screen sees them (from GET /api/admin/cuts).
export const CUT_FEE_TYPES = ['free', 'per_kg', 'per_piece'] as const;
export type CutFeeType = (typeof CUT_FEE_TYPES)[number];

export type CutRow = {
  id: string;
  code: string;
  name: string;
  /** Shown to pickers next to the cut on the pick list. */
  instructions: string | null;
  feeType: CutFeeType;
  /** Add-on in centavos; 0 when free. Per kg or per piece, from feeType. */
  feeCents: number;
  /** Extra minutes added to the order's prep target. */
  prepMins: number;
  /** Offered to shoppers. */
  isActive: boolean;
  /** Top-level categories it is offered on, by name. */
  categories: { id: string; name: string; showInApp: boolean }[];
  createdAt: string;
  updatedAt: string;
  /** "Role · Name" (lib/actor-label.ts); null when the user was deleted. */
  createdByName: string | null;
  updatedByName: string | null;
};
