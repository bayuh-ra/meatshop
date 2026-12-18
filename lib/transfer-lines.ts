import { formatQty, toBaseUnits } from '../schema/inventory';
import type { StockRow } from '../types/inventory';

/** One product of a transfer, as typed. A product is on the list once. */
export type TransferDraftLine = { productId: string; quantity: string };

/** Puts a product on top of the list. If it is already there, counted items go up by 1 and weighed ones are left to type. */
export function addTransferProduct(lines: TransferDraftLine[], p: Pick<StockRow, 'productId' | 'unit'>): { lines: TransferDraftLine[]; isRepeat: boolean } {
  const old = lines.find((l) => l.productId === p.productId);
  if (!old) return { lines: [{ productId: p.productId, quantity: p.unit === 'kg' ? '' : '1' }, ...lines], isRepeat: false };
  if (p.unit === 'kg' || !/^\d*$/.test(old.quantity.trim())) return { lines, isRepeat: true };
  return { lines: lines.map((l) => (l === old ? { ...l, quantity: String(Number(l.quantity.trim()) + 1) } : l)), isRepeat: true };
}

/** What is wrong with a line, and what stays on hand here. Only sending is limited by the stock on hand. */
export function checkTransferLine(
  p: Pick<StockRow, 'unit' | 'onHand'> | undefined,
  quantity: string,
  isSend: boolean,
): { error?: string; isOver: boolean; left: number | null } {
  if (!p) return { error: 'Remove this product', isOver: false, left: null };
  try {
    const qty = toBaseUnits(p.unit, quantity);
    if (isSend && qty > p.onHand) return { error: p.onHand ? `Only ${formatQty(p.unit, p.onHand)} left` : 'None left at this branch', isOver: true, left: null };
    return { isOver: false, left: p.onHand - qty };
  } catch (err) {
    return { error: (err as Error).message, isOver: false, left: null };
  }
}
