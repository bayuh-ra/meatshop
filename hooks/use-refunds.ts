'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/constants/query-keys';
import { apiFetch } from '@/lib/api-client';
import type { RefundInput } from '@/schema/refund';
import type { RefundRow } from '@/services/refunds';

// Under the orders key, so anything that refreshes orders refreshes their refunds too.
const refundsKey = (orderId: string) => [...queryKeys.orders, orderId, 'refunds'];

/** The refunds already made on an order. */
export function useRefunds(orderId: string) {
  return useQuery({
    queryKey: refundsKey(orderId),
    queryFn: () => apiFetch<{ refunds: RefundRow[] }>(`/api/admin/orders/${orderId}/refunds`).then((r) => r.refunds),
  });
}

/** Record a refund. A refusal also refreshes, since someone else may have refunded first. */
export function useCreateRefund(orderId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: RefundInput) =>
      apiFetch<{ refund: RefundRow }>(`/api/admin/orders/${orderId}/refunds`, { method: 'POST', body: input }),
    onSettled: () => qc.invalidateQueries({ queryKey: queryKeys.orders }),
  });
}
