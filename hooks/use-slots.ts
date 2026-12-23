'use client';

import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/constants/query-keys';
import { apiFetch } from '@/lib/api-client';
import type { Slot } from '@/lib/orders/slots';

/** The times that can be picked for an order at a branch. */
export function useSlots(branchId: string | undefined, fulfillment: 'delivery' | 'pickup') {
  return useQuery({
    queryKey: [...queryKeys.slots, branchId, fulfillment],
    queryFn: async () => (await apiFetch<{ slots: Slot[] }>(`/api/orders/slots?branchId=${branchId}&fulfillment=${fulfillment}`)).slots,
    enabled: !!branchId,
  });
}
