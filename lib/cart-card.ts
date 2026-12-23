// Pure rules for what a product card or page may put in the cart.
import type { CartLine } from '../contexts/cart';
import { lineSubtotalCents } from './orders/line-amount';

type Orderable = { soldByWeight: boolean; weightChoicesG: number[] };

export type CardControl =
  | { kind: 'unavailable' }
  | { kind: 'add'; line: CartLine }
  | { kind: 'stepper'; line: CartLine }
  | { kind: 'options'; inCart: number };

/** Weighed goods need a listed pack size; without one they cannot be ordered online. */
export const canOrder = (p: Orderable) => !p.soldByWeight || p.weightChoicesG.length > 0;

/** Price of one unit: one pack of `grams` for weighed goods (priceCents is per kg), else priceCents. */
export function packCents(priceCents: number, soldByWeight: boolean, grams?: number): number {
  return lineSubtotalCents(priceCents, soldByWeight, { qty: 1, weightKg: grams === undefined ? undefined : grams / 1000 });
}

/** A card can add or step only when there is one pack size and at most one line; otherwise the product page decides. */
export function cardControl(p: Orderable & { id: string }, lines: CartLine[]): CardControl {
  if (!canOrder(p)) return { kind: 'unavailable' };
  const mine = lines.filter((l) => l.productId === p.id);
  const options = { kind: 'options', inCart: mine.reduce((sum, l) => sum + l.qty, 0) } as const;
  if (p.soldByWeight && p.weightChoicesG.length > 1) return options;
  const weightKg = p.soldByWeight ? p.weightChoicesG[0] / 1000 : undefined;
  if (mine.length === 0) return { kind: 'add', line: { productId: p.id, qty: 1, ...(weightKg !== undefined && { weightKg }) } };
  return mine.length === 1 && mine[0].weightKg === weightKg ? { kind: 'stepper', line: mine[0] } : options;
}
