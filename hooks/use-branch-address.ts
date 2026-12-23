'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/constants/query-keys';
import { apiFetch } from '@/lib/api-client';
import type { AddressInput } from '@/schema/address';
import type { SavedAddress } from '@/types/address';

const url = (branchId: string) => `/api/admin/branches/${branchId}/address`;

/** A branch's address; null while none has been saved. */
export function useBranchAddress(branchId: string) {
  return useQuery({
    queryKey: [...queryKeys.branchAddress, branchId],
    queryFn: async () => (await apiFetch<{ address: SavedAddress | null }>(url(branchId))).address,
  });
}

export function useSaveBranchAddress(branchId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: AddressInput) => apiFetch<{ id: string }>(url(branchId), { method: 'PUT', body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.branchAddress }),
  });
}
