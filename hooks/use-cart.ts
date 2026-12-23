'use client';

import { useSyncExternalStore } from 'react';
import { cartCount, getCartLines, subscribeCart, type CartLine } from '@/contexts/cart';
import { useQuote } from '@/hooks/use-quote';

const SERVER_LINES: CartLine[] = [];
const noChange = () => () => {};

/** The cart lines; empty on the server and during hydration. */
export function useCartLines(): CartLine[] {
  return useSyncExternalStore(subscribeCart, getCartLines, () => SERVER_LINES);
}

/** False until the saved cart can be read, so a screen does not call it empty too early. */
export function useCartReady(): boolean {
  return useSyncExternalStore(noChange, () => true, () => false);
}

/** The lines as the quote takes them. Notes do not change the price, so typing one does not re-quote. */
export const quoteLines = (lines: CartLine[]) => lines.map(({ productId, qty, weightKg, cutId }) => ({ productId, qty, weightKg, cutId }));

/** Item count and goods total (cut fees in, delivery out) for the header. The total comes from the quote. */
export function useCartSummary(branchId: string) {
  const lines = useCartLines();
  const count = cartCount(lines);
  const quote = useQuote(branchId && lines.length ? { branchId, fulfillment: 'pickup', lines: quoteLines(lines) } : null);
  const cents = count && quote.data ? quote.data.subtotalCents + quote.data.cutFeesCents : 0;
  // Nothing priced (every line out of stock or gone): show no amount rather than ₱0.00.
  return { count, totalCents: cents > 0 ? cents : undefined };
}
