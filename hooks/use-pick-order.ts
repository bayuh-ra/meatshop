'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/constants/query-keys';
import { apiFetch } from '@/lib/api-client';
import type { OrderRow } from '@/prisma/helper/order';
import type { PickOrderInput } from '@/schema/order-picking';

/** Save the picker's lines. A refusal also refreshes, since someone else may have moved the order on. */
export function usePickOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, items }: { id: string } & PickOrderInput) =>
      apiFetch<{ order: OrderRow }>(`/api/admin/orders/${id}/items`, { method: 'PATCH', body: { items } }),
    onSettled: () => qc.invalidateQueries({ queryKey: queryKeys.orders }),
  });
}
