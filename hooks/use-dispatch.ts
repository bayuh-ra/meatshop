'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/constants/query-keys';
import { apiFetch } from '@/lib/api-client';
import type { OrderRow } from '@/prisma/helper/order';

/** Put a rider on an order. A refusal (e.g. someone else got there first) also refreshes the orders. */
export function useAssignRider() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, riderId }: { id: string; riderId: string }) =>
      apiFetch<{ order: OrderRow }>(`/api/admin/orders/${id}/assign`, { method: 'POST', body: { riderId } }),
    onSettled: () => qc.invalidateQueries({ queryKey: queryKeys.orders }),
  });
}
