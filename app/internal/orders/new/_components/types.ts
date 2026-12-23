import type { CutFeeType } from '@/prisma/generated/enums';
import type { ZoneBranch } from '@/types/delivery-zone';

export type OrderBranch = ZoneBranch & { pickupEnabled: boolean };

/** A product as the new-order screen needs it; `branches` lists only where it can be sold. */
export type OrderProduct = {
  id: string; name: string; sku: string; barcode: string | null; category: string | null; soldByWeight: boolean; photo?: string;
  cutOptionIds: string[];
  /** The pack weights a weighed product is sold in; empty means it cannot be ordered yet. */
  weightChoicesG: number[];
  /** `onHand` is base units: grams for weighed goods. */
  branches: { branchId: string; priceCents: number; onHand: number }[];
};

export type OrderCut = { id: string; name: string; feeType: CutFeeType; feeCents: number };

/** One ticket line. `amount` is the count as typed; weighed goods also pick the pack weight in grams. */
export type TicketLine = { productId: string; amount: string; weightG?: number; cutId: string; note: string };

/** The delivery address being entered; the pin is set by clicking the map or picking a saved address. */
export type AddressDraft = { line: string; pin?: { lat: number; lng: number } };
