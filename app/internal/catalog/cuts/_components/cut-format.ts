import type { CutFeeType } from '@/types/cut';

const peso = new Intl.NumberFormat('en-PH', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const UNIT: Record<Exclude<CutFeeType, 'free'>, string> = { per_kg: 'kg', per_piece: 'pc' };

/** "Free", "+ ₱20/kg", "+ ₱12.50/pc". Centavos show only when there are some. */
export function formatFee(feeType: CutFeeType, feeCents: number): string {
  if (feeType === 'free') return 'Free';
  const pesos = feeCents / 100;
  const amount = Number.isInteger(pesos) ? peso.format(pesos) : pesos.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `+ ₱${amount}/${UNIT[feeType]}`;
}
