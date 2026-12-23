'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/constants/query-keys';
import { apiFetch } from '@/lib/api-client';
import type { OrderRow } from '@/prisma/helper/order';
import type { StaffOrderInput } from '@/schema/staff-order';

/** Create a walk-in or phone order for a customer. The body carries no prices. */
export function useCreateOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: StaffOrderInput) => apiFetch<{ order: OrderRow }>('/api/admin/orders/create', { method: 'POST', body: input }),
    // Settled, not just success: a refused order may mean the slot has just filled up.
    onSettled: () => Promise.all([queryKeys.orders, queryKeys.products, queryKeys.inventory, queryKeys.slots].map((queryKey) => qc.invalidateQueries({ queryKey }))),
  });
}
