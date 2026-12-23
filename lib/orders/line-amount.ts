// Pure line money rules in integer centavos, shared by priceOrder (server) and the staff new-order preview.
import type { CutFeeType } from '../../prisma/generated/enums';

type Amount = { qty: number; weightKg?: number };

/** Total grams on a weighed line: every pack counts. Pricing, stock and the quote all use this. */
export function lineGrams({ qty, weightKg }: Amount): number {
  return Math.round((weightKg ?? 1) * 1000) * qty;
}

/** Weighed goods are price per kg x total kg; everything else price x quantity. */
export function lineSubtotalCents(priceCents: number, soldByWeight: boolean, amount: Amount): number {
  return soldByWeight ? Math.round((priceCents * lineGrams(amount)) / 1000) : priceCents * amount.qty;
}

export function cutFeeCents(cut: { feeType: CutFeeType; feeCents: number } | undefined, amount: Amount): number {
  if (cut?.feeType === 'per_piece') return cut.feeCents * amount.qty;
  if (cut?.feeType === 'per_kg') return Math.round((cut.feeCents * lineGrams(amount)) / 1000);
  return 0;
}
