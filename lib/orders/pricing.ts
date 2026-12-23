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
//   * Delivery fee follows the innermost active DeliveryZone containing the distance
//     from the branch address to the order's pin (rules in ./delivery-fee.ts; no
//     surcharges). Out-of-area and below-minimum orders are only flagged here.
import type { Prisma, PrismaClient } from '../../prisma/generated/client';
import { invalid, notFound } from '../../services/access/shared';
import type { PlaceOrderInput } from '../../schema/orders';
import { computeDeliveryFee, haversineKm, type DeliveryFee } from './delivery-fee';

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
  /** False when a delivery order is outside every active zone of the branch. Pickup is always true. */
  deliverable: boolean;
  /** True when the subtotal is under the matched zone's minimum order. */
  belowMinOrder: boolean;
}

/** Km from the branch's address to the order's pin, or null when either has no coordinates. */
async function deliveryDistanceKm(db: Db, input: PlaceOrderInput): Promise<number | null> {
  const { lat, lng } = input.deliveryAddress ?? {};
  if (lat === undefined || lng === undefined) return null;
  const branch = await db.branch.findUnique({
    where: { id: input.branchId },
    select: { address: { select: { latitude: true, longitude: true } } },
  });
  if (!branch?.address) return null;
  return haversineKm({ lat: Number(branch.address.latitude), lng: Number(branch.address.longitude) }, { lat, lng });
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

  let delivery: DeliveryFee = { deliveryFeeCents: 0, deliveryZoneId: null, deliverable: true, belowMinOrder: false };
  if (input.fulfillment === 'delivery') {
    const zones = await db.deliveryZone.findMany({ where: { branchId: input.branchId, isActive: true } });
    delivery = computeDeliveryFee(
      zones.map((z) => ({ ...z, fromKm: Number(z.fromKm), radiusKm: Number(z.radiusKm) })),
      { distanceKm: await deliveryDistanceKm(db, input), subtotalCents },
    );
  }
  const { deliveryFeeCents, deliveryZoneId, deliverable, belowMinOrder } = delivery;

  const storeDiscountCents = 0;
  const specialDiscountCents = 0;
  const totalCents = subtotalCents + cutFeesCents + deliveryFeeCents - storeDiscountCents - specialDiscountCents;

  return { items, deliveryZoneId, prepMinutes, subtotalCents, storeDiscountCents, specialDiscountCents, cutFeesCents, deliveryFeeCents, totalCents, deliverable, belowMinOrder };
}
