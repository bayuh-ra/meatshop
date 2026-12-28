'use client';

import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/constants/query-keys';
import { apiFetch } from '@/lib/api-client';
import type { DaySummary } from '@/types/end-of-day';

/** The End of Day figures. Under the cod key, so recording a remittance refreshes them. */
export function useDaySummary(date: string, branchId: string, enabled: boolean) {
  const params = new URLSearchParams({ date, ...(branchId && { branchId }) });
  return useQuery({
    queryKey: [...queryKeys.cod, 'day', date, branchId],
    queryFn: () => apiFetch<DaySummary>(`/api/admin/orders/end-of-day?${params}`),
    refetchInterval: 30_000,
    enabled,
  });
}
