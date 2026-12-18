'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/constants/query-keys';
import { apiFetch } from '@/lib/api-client';
import type { BulkApplyInput, BulkInput, HistoryQuery, SetPricesInput } from '@/schema/pricing';
import type { BulkLine, PriceChange, PriceGrid } from '@/types/pricing';

const gridKey = [...queryKeys.pricing, 'grid'] as const;
const historyKey = (q: HistoryQuery) => [...queryKeys.pricing, 'history', q] as const;

/** Refreshes the grid, the changed-prices list and the Products list (it shows prices). Also used after a 409. */
export function useRefreshPrices() {
  const qc = useQueryClient();
  return () => Promise.all([qc.invalidateQueries({ queryKey: queryKeys.pricing }), qc.invalidateQueries({ queryKey: queryKeys.products })]);
}

export function usePriceGrid(initial?: PriceGrid) {
  return useQuery({
    queryKey: gridKey,
    queryFn: () => apiFetch<PriceGrid>('/api/admin/pricing'),
    initialData: initial,
  });
}

export function useSetPrices() {
  const refresh = useRefreshPrices();
  return useMutation({
    mutationFn: (input: SetPricesInput) => apiFetch<{ changed: number }>('/api/admin/pricing/prices', { method: 'PATCH', body: input }),
    onSuccess: refresh,
  });
}

export function useBulkPreview() {
  return useMutation({
    mutationFn: async (input: BulkInput) => (await apiFetch<{ lines: BulkLine[] }>('/api/admin/pricing/bulk/preview', { method: 'POST', body: input })).lines,
  });
}

export function useBulkApply() {
  const refresh = useRefreshPrices();
  return useMutation({
    mutationFn: (input: BulkApplyInput) => apiFetch<{ changed: number }>('/api/admin/pricing/bulk', { method: 'POST', body: input }),
    onSuccess: refresh,
  });
}

export function usePriceHistory(q: HistoryQuery) {
  return useQuery({
    queryKey: historyKey(q),
    queryFn: async () => {
      const sp = new URLSearchParams({ from: q.from, to: q.to });
      if (q.branchId) sp.set('branchId', q.branchId);
      return (await apiFetch<{ changes: PriceChange[] }>(`/api/admin/pricing/history?${sp}`)).changes;
    },
  });
}
