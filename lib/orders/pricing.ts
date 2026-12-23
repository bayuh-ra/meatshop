// Server-authoritative order pricing. The client never sends money; every
// amount here is computed from the database in integer cents.
//
// v1 (thin spine) scope — see docs/superpowers/specs/2026-12-23-orders-thin-spine-design.md:
//   * Unit price is BranchProduct.priceCents for the (branch, product). A product
//     not sold at the branch, or marked unavailable, is rejected.
//   * Weighted products are priced priceCents x weightKg (kg); OrderItem.quantity
//     is 1 for a weighted line. Non-weight products are priceCents x qty.
//   * Cut fee from the chosen CutOption: per_piece x qty, per_kg x weightKg, free = 0.
//   * The Discount table and special-discount programs are NOT applied in v1
//     (store/special/line discounts = 0); deferred to a later slice.
//   * Delivery fee uses the innermost active DeliveryZone's flat/base fee only
//     (no distance maths or surcharges); free-above threshold is honoured.
import type { Prisma, PrismaClient } from '../../prisma/generated/client';
import { invalid, notFound } from '../../services/access/shared';
import type { PlaceOrderInput } from '../../schema/orders';

type Db = PrismaClient | Prisma.TransactionClient;

export interface PricedLine {
  productId: string;
  branchProductId: string;
  productName: string;
  sku: string;
  quantity: number;
  soldByWeight: boolean;
  estWeightG: number | null;
  unitPriceCents: number;
  lineSubtotalCents: number;
  totalDiscountCents: number;
  finalPriceCents: number;
  cutOptionId: string | null;
  cutName: string | null;
  cutFeeCents: number;
  specialEligible: boolean;
  note: string | null;
}

export interface PricedOrder {
  items: PricedLine[];
  deliveryZoneId: string | null;
  prepMinutes: number;
  subtotalCents: number;
  storeDiscountCents: number;
  specialDiscountCents: number;
  cutFeesCents: number;
  deliveryFeeCents: number;
  totalCents: number;
}

export async function priceOrder(db: Db, input: PlaceOrderInput): Promise<PricedOrder> {
  const items: PricedLine[] = [];
  let subtotalCents = 0;
  let cutFeesCents = 0;
  let prepMinutes = 0;

  for (const line of input.lines) {
    const bp = await db.branchProduct.findUnique({
      where: { productId_branchId: { productId: line.productId, branchId: input.branchId } },
      include: { product: true },
    });
    if (!bp) throw notFound('Product');
    if (!bp.isAvailable) throw invalid('product', `${bp.product.name} is not available at this branch`);

    const prod = bp.product;
    const units = prod.soldByWeight ? (line.weightKg ?? 1) : line.qty;
    const lineSubtotalCents = Math.round(bp.priceCents * units);

    let cutOptionId: string | null = null;
    let cutName: string | null = null;
    let cutFeeCents = 0;
    if (line.cutId) {
      const cut = await db.cutOption.findUnique({ where: { id: line.cutId } });
      if (!cut || !cut.isActive) throw invalid('cut', 'Cut option is not available');
      cutOptionId = cut.id;
      cutName = cut.name;
      if (cut.feeType === 'per_piece') cutFeeCents = cut.feeCents * line.qty;
      else if (cut.feeType === 'per_kg') cutFeeCents = Math.round(cut.feeCents * (line.weightKg ?? 1));
      else cutFeeCents = 0; // free
      prepMinutes += cut.prepMins;
    }

    const totalDiscountCents = 0; // v1: discount engine not applied
    const finalPriceCents = lineSubtotalCents + cutFeeCents - totalDiscountCents;

    items.push({
      productId: prod.id,
      branchProductId: bp.id,
      productName: prod.name,
      sku: prod.sku,
      quantity: prod.soldByWeight ? 1 : line.qty,
      soldByWeight: prod.soldByWeight,
      estWeightG: prod.estWeightG ?? null,
      unitPriceCents: bp.priceCents,
      lineSubtotalCents,
      totalDiscountCents,
      finalPriceCents,
      cutOptionId,
      cutName,
      cutFeeCents,
      specialEligible: prod.specialDiscountEligible,
      note: line.note ?? null,
    });

    subtotalCents += lineSubtotalCents;
    cutFeesCents += cutFeeCents;
  }

  let deliveryFeeCents = 0;
  let deliveryZoneId: string | null = null;
  if (input.fulfillment === 'delivery') {
    const zone = await db.deliveryZone.findFirst({
      where: { branchId: input.branchId, isActive: true },
      orderBy: { radiusKm: 'asc' },
    });
    if (zone) {
      deliveryZoneId = zone.id;
      deliveryFeeCents = zone.feeModel === 'flat' ? (zone.flatFeeCents ?? 0) : (zone.baseFeeCents ?? zone.flatFeeCents ?? 0);
      if (zone.freeAboveCents != null && subtotalCents >= zone.freeAboveCents) deliveryFeeCents = 0;
    }
  }

  const storeDiscountCents = 0;
  const specialDiscountCents = 0;
  const totalCents = subtotalCents + cutFeesCents + deliveryFeeCents - storeDiscountCents - specialDiscountCents;

  return { items, deliveryZoneId, prepMinutes, subtotalCents, storeDiscountCents, specialDiscountCents, cutFeesCents, deliveryFeeCents, totalCents };
}
