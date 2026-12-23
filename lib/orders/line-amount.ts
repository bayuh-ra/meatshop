// Pure line money rules in integer centavos, shared by priceOrder (server) and the staff new-order preview.
import type { CutFeeType } from '../../prisma/generated/enums';

type Amount = { qty: number; weightKg?: number };

/** Weighed goods are price x kg; everything else price x quantity. */
export function lineSubtotalCents(priceCents: number, soldByWeight: boolean, { qty, weightKg }: Amount): number {
  return Math.round(priceCents * (soldByWeight ? (weightKg ?? 1) : qty));
}

export function cutFeeCents(cut: { feeType: CutFeeType; feeCents: number } | undefined, { qty, weightKg }: Amount): number {
  if (cut?.feeType === 'per_piece') return cut.feeCents * qty;
  if (cut?.feeType === 'per_kg') return Math.round(cut.feeCents * (weightKg ?? 1));
  return 0;
}
