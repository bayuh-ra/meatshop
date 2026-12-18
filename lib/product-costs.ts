// Cost changes and supplier totals of one product, worked out from its deliveries (oldest first).
import type { CostChange, Delivery, SupplierSummary } from '../types/product-history';

/** The first delivery at each branch, then every delivery whose unit cost changed. Newest first. */
export function costChanges(deliveries: Delivery[]): CostChange[] {
  const last = new Map<string, number>();
  const rows: CostChange[] = [];
  for (const d of deliveries) {
    const oldCents = last.get(d.branchId) ?? null;
    last.set(d.branchId, d.unitCostCents);
    if (oldCents === d.unitCostCents) continue;
    rows.push({ id: d.id, at: d.at, number: d.number, branchName: d.branchName, supplierName: d.supplierName, oldCents, newCents: d.unitCostCents });
  }
  return rows.reverse();
}

/** One row per supplier, the one who delivered last first. Deliveries without a supplier share one row. */
export function supplierSummaries(deliveries: Delivery[]): SupplierSummary[] {
  const rows = new Map<string | null, SupplierSummary>();
  const receivings = new Map<string | null, Set<string>>();
  for (const d of deliveries) {
    const numbers = (receivings.get(d.supplierId) ?? new Set<string>()).add(d.number);
    receivings.set(d.supplierId, numbers);
    rows.set(d.supplierId, {
      supplierId: d.supplierId,
      supplierName: d.supplierName,
      lastAt: d.at,
      lastCostCents: d.unitCostCents,
      deliveries: numbers.size,
      quantity: (rows.get(d.supplierId)?.quantity ?? 0) + d.quantity,
    });
  }
  return [...rows.values()].sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}

/** Cost in cents of a quantity in base units: weighed stock is stored in grams but costed per kg. */
export const qtyCostCents = (unit: string, quantity: number, unitCostCents: number) => Math.round((quantity * unitCostCents) / (unit === 'kg' ? 1000 : 1));
