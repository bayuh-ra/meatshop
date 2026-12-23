'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/constants/query-keys';
import { apiFetch } from '@/lib/api-client';
import type { QuoteInput } from '@/schema/quote';
import type { QuoteResult } from '@/services/quote';

/** Live totals and availability for a cart. Pass null while there is no branch or the cart is empty. */
export function useQuote(input: QuoteInput | null) {
  return useQuery({
    queryKey: [...queryKeys.quote, input],
    queryFn: () => apiFetch<{ quote: QuoteResult }>('/api/orders/quote', { method: 'POST', body: input }).then((r) => r.quote),
    enabled: !!input?.lines.length,
    // Keeps the old totals on screen while a changed cart is re-priced.
    placeholderData: keepPreviousData,
  });
}
