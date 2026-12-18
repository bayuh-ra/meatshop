// The history tabs of one product: stock movements, cost changes, suppliers and price changes.
// Read only. Branch staff see only their own branch.
import type { SessionUser } from '../lib/auth/session';
import { manilaToday } from '../lib/manila-date';
import { costChanges, supplierSummaries } from '../lib/product-costs';
import { branchWhere } from '../lib/rbac/branch';
import { findMovements, findOpenBatches, findProductDeliveries } from '../prisma/helper/inventory';
import type { PriceChange } from '../types/pricing';
import type { Delivery, ProductStockHistory } from '../types/product-history';
import { MOVEMENTS_LIMIT, toMovementRow } from './inventory/movements';
import { onHand } from './inventory/stock';
import { priceChangesOf } from './pricing';

export async function getStockHistory(actor: SessionUser, productId: string): Promise<ProductStockHistory> {
  const where = { productId, ...branchWhere(actor) };
  const [batches, movements, lines] = await Promise.all([findOpenBatches(where), findMovements({ branchProduct: where }, MOVEMENTS_LIMIT), findProductDeliveries(where)]);
  const deliveries: Delivery[] = lines.map((l) => ({
    id: l.id,
    at: l.receiving.receivedAt.toISOString(),
    number: l.receiving.number,
    branchId: l.branchProduct.branchId,
    branchName: l.branchProduct.branch.name,
    supplierId: l.receiving.supplier?.id ?? null,
    supplierName: l.receiving.supplier?.name ?? null,
    quantity: l.quantity,
    unitCostCents: l.unitCostCents,
  }));
  return {
    onHand: onHand(batches, manilaToday()),
    movements: movements.map((m) => ({ ...toMovementRow(m), branchName: m.branchProduct.branch.name })),
    costs: costChanges(deliveries),
    suppliers: supplierSummaries(deliveries),
    lastDelivery: deliveries.at(-1) ?? null,
  };
}

/** Price changes of one product, newest first (at most 500). */
export function listProductPrices(actor: SessionUser, productId: string): Promise<PriceChange[]> {
  return priceChangesOf(productId, branchWhere(actor).branchId, MOVEMENTS_LIMIT);
}
