import type { MovementRow } from './inventory';

/** One posted delivery line of a product. Quantity is base units (grams when unit = kg). */
export type Delivery = {
  id: string;
  at: string;
  number: string;
  branchId: string;
  branchName: string;
  supplierId: string | null;
  supplierName: string | null;
  quantity: number;
  unitCostCents: number;
};

/** A delivery whose unit cost differs from the one before it at that branch. */
export type CostChange = Pick<Delivery, 'id' | 'at' | 'number' | 'branchName' | 'supplierName'> & {
  /** null for the first delivery. */
  oldCents: number | null;
  newCents: number;
};

/** Everything one supplier delivered of a product. */
export type SupplierSummary = {
  supplierId: string | null;
  supplierName: string | null;
  lastAt: string;
  lastCostCents: number;
  deliveries: number;
  quantity: number;
};

export type ProductMovement = MovementRow & { branchName: string };

/** Stock and deliveries of one product; only for people who can see Inventory. */
export type ProductStockHistory = {
  /** Non-expired stock over the branches the user can see. */
  onHand: number;
  movements: ProductMovement[];
  costs: CostChange[];
  suppliers: SupplierSummary[];
  lastDelivery: Delivery | null;
};

