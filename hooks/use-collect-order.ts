'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/constants/query-keys';
import { apiFetch } from '@/lib/api-client';
import type { OrderRow } from '@/prisma/helper/order';
import type { CollectInput } from '@/schema/collect';

/** Hand a pickup order over. A refusal also refreshes, since someone else may have moved the order on. */
export function useCollectOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, pin }: { id: string } & CollectInput) =>
      apiFetch<{ order: OrderRow }>(`/api/admin/orders/${id}/collect`, { method: 'POST', body: { pin } }),
    onSettled: () => qc.invalidateQueries({ queryKey: queryKeys.orders }),
  });
}
