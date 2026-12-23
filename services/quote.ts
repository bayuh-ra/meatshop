// The price quote for a cart, before any order exists. Money comes from priceOrder; this adds what it does
// not check (visibility, stock) and flags bad lines instead of failing the whole cart. Advisory only:
// placement prices and checks again. v1 ignores safetyBuffer, matching what placement enforces.
import { prisma } from '../lib/db';
import type { SessionUser } from '../lib/auth/session';
import { priceOrder } from '../lib/orders/pricing';
import { effectiveSettingCents } from '../lib/settings/effective';
import { findOnHand, findSellableProducts } from '../prisma/helper/quote';
import type { QuoteInput } from '../schema/quote';

export type QuoteLineProblem = 'unavailable' | 'cut_unavailable' | 'out_of_stock' | 'insufficient_stock';

export interface QuoteLine {
  productId: string;
  available: boolean;
  reason?: QuoteLineProblem;
  /** Money and weight are 0 / null on a line that is not available. */
  unitCents: number;
  /** Without the cut fee, so the lines add up to subtotalCents. */
  lineCents: number;
  /** Weighed goods: grams on this line. Otherwise the product's estimated grams, if it has one. */
  estWeightG: number | null;
}

export interface QuoteResult {
  lines: QuoteLine[];
  subtotalCents: number;
  cutFeesCents: number;
  deliveryFeeCents: number;
  totalCents: number;
  deliverable: boolean;
  /** How much more the subtotal needs to reach minOrderCents; 0 when it does. */
  belowMinOrderCents: number;
  minOrderCents: number;
}

/** `customer` is unused in v1: a quote is the same for everyone, and login is asked for at checkout. */
export async function quoteOrder(_customer: SessionUser | null, input: QuoteInput): Promise<QuoteResult> {
  const { branchId, lines } = input;
  const productIds = [...new Set(lines.map((l) => l.productId))];
  const [products, onHand] = await Promise.all([findSellableProducts(branchId, productIds), findOnHand(branchId, productIds)]);
  const sellable = new Map(products.map((p) => [p.id, p]));

  const problems: (QuoteLineProblem | undefined)[] = lines.map((l) => {
    const product = sellable.get(l.productId);
    if (!product) return 'unavailable';
    if (l.cutId && !product.productCutOptions.some((c) => c.cutOptionId === l.cutId)) return 'cut_unavailable';
    return undefined;
  });

  // Stock is checked on the total per product: grams for weighed goods, pieces otherwise.
  const grams = (l: QuoteInput['lines'][number]) => Math.round((l.weightKg ?? 1) * 1000) * l.qty;
  const wanted = new Map<string, number>();
  lines.forEach((l, i) => {
    if (problems[i]) return;
    const units = sellable.get(l.productId)!.soldByWeight ? grams(l) : l.qty;
    wanted.set(l.productId, (wanted.get(l.productId) ?? 0) + units);
  });
  lines.forEach((l, i) => {
    if (problems[i]) return;
    const have = onHand.get(l.productId) ?? 0;
    if (wanted.get(l.productId)! > have) problems[i] = have > 0 ? 'insufficient_stock' : 'out_of_stock';
  });

  const good = lines.filter((_, i) => !problems[i]);
  const priced = await priceOrder(prisma, { ...input, lines: good });

  let next = 0;
  const quoted: QuoteLine[] = lines.map((l, i) => {
    const reason = problems[i];
    if (reason) return { productId: l.productId, available: false, reason, unitCents: 0, lineCents: 0, estWeightG: null };
    const item = priced.items[next++];
    return {
      productId: l.productId,
      available: true,
      unitCents: item.unitPriceCents,
      lineCents: item.lineSubtotalCents,
      estWeightG: item.soldByWeight ? grams(l) : item.estWeightG,
    };
  });

  const [shopMin, zone] = await Promise.all([
    effectiveSettingCents(prisma, 'minOrder', branchId),
    priced.deliveryZoneId ? prisma.deliveryZone.findUnique({ where: { id: priced.deliveryZoneId }, select: { minOrderCents: true } }) : null,
  ]);
  const minOrderCents = Math.max(shopMin, zone?.minOrderCents ?? 0);
  // With nothing to buy there is nothing to deliver, so no fee.
  const deliveryFeeCents = good.length ? priced.deliveryFeeCents : 0;

  return {
    lines: quoted,
    subtotalCents: priced.subtotalCents,
    cutFeesCents: priced.cutFeesCents,
    deliveryFeeCents,
    totalCents: priced.totalCents - priced.deliveryFeeCents + deliveryFeeCents,
    deliverable: priced.deliverable,
    belowMinOrderCents: Math.max(0, minOrderCents - priced.subtotalCents),
    minOrderCents,
  };
}
