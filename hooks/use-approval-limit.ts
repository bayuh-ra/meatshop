'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/constants/query-keys';
import { apiFetch } from '@/lib/api-client';

const API = '/api/admin/inventory/approval-limit';
// Under the inventory key so a save also refreshes the Receiving list, which shows the limit.
const KEY = [...queryKeys.inventory, 'approval-limit'] as const;

/** Deliveries over this many cents wait for approval. */
export function useApprovalLimit() {
  return useQuery({ queryKey: KEY, queryFn: async () => (await apiFetch<{ limitCents: number }>(API)).limitCents });
}

/** `limit` is whole pesos as typed, e.g. '25000'. */
export function useSaveApprovalLimit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (limit: string) => apiFetch<{ limitCents: number }>(API, { method: 'PUT', body: { limit } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.inventory }),
  });
}
