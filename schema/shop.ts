// Inputs for the public shop (browsing). Prices and products are read-only here.
import { z } from 'zod';

export const SHOP_BRANCH_COOKIE = 'shop_branch';

export const shopBranchSchema = z.object({ branchId: z.uuid() });
export type ShopBranchInput = z.infer<typeof shopBranchSchema>;

export const shopSearchSchema = z.object({ q: z.string().trim().max(80).default('') });

export const UNIT_LABEL = { kg: 'kg', piece: 'pc', pack: 'pack', tray: 'tray' } as const;
export type ShopUnit = keyof typeof UNIT_LABEL;
