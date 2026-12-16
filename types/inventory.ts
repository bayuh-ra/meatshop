import type { MovementType, ProductUnit } from '../prisma/generated/enums';

export type { MovementType };

export const STOCK_STATUSES = ['in_stock', 'low', 'out', 'expired'] as const;
export type StockStatus = (typeof STOCK_STATUSES)[number];

/** Reasons staff may pick when adjusting stock by hand. */
export const ADJUST_REASONS = ['adjustment', 'wastage'] as const;
export type AdjustReason = (typeof ADJUST_REASONS)[number];

export const MOVEMENT_TYPES = [
  'receiving', 'sale', 'refund_restock', 'adjustment', 'wastage', 'expiry_write_off', 'count_correction', 'transfer_out', 'transfer_in',
] as const satisfies readonly MovementType[];

export const MOVEMENT_LABEL: Record<MovementType, string> = {
  receiving: 'Receiving',
  sale: 'Sale',
  refund_restock: 'Refund restock',
  adjustment: 'Adjustment',
  wastage: 'Wastage',
  expiry_write_off: 'Expiry write-off',
  count_correction: 'Count correction',
  transfer_out: 'Transfer out',
  transfer_in: 'Transfer in',
};

/** Branches the user may pick on the Inventory screen. */
export type InventoryBranch = { id: string; name: string; status: string };

/** One product at one branch. Quantities are base units: grams when unit = kg, otherwise count. */
export type StockRow = {
  branchProductId: string;
  productId: string;
  sku: string;
  barcode: string | null;
  name: string;
  /** The first photo, if there is one. */
  photoUrl: string | null;
  categoryName: string | null;
  unit: ProductUnit;
  /** Non-expired stock (expiry date on or after today, Manila). */
  onHand: number;
  expiredQty: number;
  reorderPoint: number;
  statuses: StockStatus[];
};

export type BatchRow = {
  id: string;
  batchCode: string | null;
  receivedAt: string;
  /** 'YYYY-MM-DD' */
  expiryDate: string;
  quantity: number;
  expired: boolean;
};

export type MovementRow = {
  id: string;
  at: string;
  productId: string;
  sku: string;
  name: string;
  unit: ProductUnit;
  type: MovementType;
  /** Signed: + in, − out. */
  quantity: number;
  reason: string | null;
  byName: string | null;
};

/** One posted receiving in the Receiving list. */
export type ReceivingRow = {
  id: string;
  number: string;
  receivedAt: string;
  supplierName: string | null;
  receiptNo: string;
  note: string | null;
  lineCount: number;
  /** Sum of quantity x unit cost over the lines, in cents. */
  totalCents: number;
  receivedByName: string | null;
};

/** An active supplier the receive dialog may pick. */
export type ReceivingSupplier = { id: string; name: string };

export type CountStatus = 'in_progress' | 'completed';

/** One physical count in the list. */
export type CountRow = {
  id: string;
  status: CountStatus;
  startedAt: string;
  completedAt: string | null;
  countedByName: string | null;
  lineCount: number;
  /** Lines with a counted quantity. */
  countedCount: number;
  /** Counted lines whose quantity differs from expected. */
  differenceCount: number;
};

/** One product line of a physical count. Quantities are base units. */
export type CountLine = {
  branchProductId: string;
  sku: string;
  name: string;
  unit: ProductUnit;
  /** On hand (non-expired) when the count started. */
  expectedQty: number;
  /** null = not counted yet. */
  countedQty: number | null;
  /**
   * Expired stock still on the shelf, worked out live (not a snapshot: there is no column for it yet).
   * Not part of expected, so staff must not count it.
   */
  expiredQty: number;
  /** A non-expired batch exists, so extra stock found goes into it (no expiry date needed). */
  hasOpenBatch: boolean;
  /** Saved expiry date ('YYYY-MM-DD') for the new batch when stock is found and no batch is in date. */
  expiryDate: string | null;
};

export type CountDetail = Omit<CountRow, 'lineCount' | 'countedCount' | 'differenceCount'> & { branchId: string; lines: CountLine[] };

// ---- Transfers ----

export const TRANSFER_STATUSES = ['requested', 'dispatched', 'received', 'cancelled'] as const;
export type TransferStatus = (typeof TRANSFER_STATUSES)[number];
export const TRANSFER_ACTIONS = ['dispatch', 'decline', 'receive'] as const;
export type TransferAction = (typeof TRANSFER_ACTIONS)[number];

export const TRANSFER_STATUS_LABEL: Record<TransferStatus, string> = {
  requested: 'Requested',
  dispatched: 'Dispatched',
  received: 'Received',
  cancelled: 'Declined',
};

/** One product of a transfer. quantity is base units (grams when unit = kg). */
export type TransferLine = { productId: string; sku: string; name: string; unit: ProductUnit; quantity: number };

/** One transfer in or out of a branch. */
export type TransferRow = {
  id: string;
  number: string;
  status: TransferStatus;
  fromBranch: { id: string; name: string };
  toBranch: { id: string; name: string };
  note: string | null;
  createdAt: string;
  requestedByName: string | null;
  dispatchedAt: string | null;
  dispatchedByName: string | null;
  receivedAt: string | null;
  receivedByName: string | null;
  cancelledAt: string | null;
  cancelledByName: string | null;
  lines: TransferLine[];
};

/** A branch a transfer may go to or come from. */
export type TransferBranch = { id: string; name: string };
