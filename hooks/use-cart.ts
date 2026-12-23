'use client';

import { useSyncExternalStore } from 'react';
import { cartCount, getCartLines, subscribeCart, type CartLine } from '@/contexts/cart';
import { useQuote } from '@/hooks/use-quote';

const SERVER_LINES: CartLine[] = [];

/** The cart lines; empty on the server and during hydration. */
export function useCartLines(): CartLine[] {
  return useSyncExternalStore(subscribeCart, getCartLines, () => SERVER_LINES);
}

/** Item count and goods total (cut fees in, delivery out) for the header. The total comes from the quote. */
export function useCartSummary(branchId: string) {
  const lines = useCartLines();
  const count = cartCount(lines);
  const quote = useQuote(
    lines.length
      // Notes do not change the price, so typing one does not re-quote.
      ? { branchId, fulfillment: 'pickup', lines: lines.map(({ productId, qty, weightKg, cutId }) => ({ productId, qty, weightKg, cutId })) }
      : null,
  );
  const totalCents = count && quote.data ? quote.data.subtotalCents + quote.data.cutFeesCents : undefined;
  return { count, totalCents };
}
