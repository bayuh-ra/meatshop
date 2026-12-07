'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { z } from 'zod';
import { apiFetch } from '@/lib/api-client';
import { queryKeys } from '@/constants/query-keys';
import type { branchSchema } from '@/schema/branch';
import type { BranchRow } from '@/types/branch';

type BranchValues = z.input<typeof branchSchema>;

/** The branches list. `initial` is what the server page already loaded. */
export function useBranches(initial?: BranchRow[]) {
  return useQuery({
    queryKey: queryKeys.branches,
    queryFn: async () => (await apiFetch<{ branches: BranchRow[] }>('/api/admin/branches')).branches,
    initialData: initial,
  });
}

// Add user lists branches too, so both lists refresh after a change.
function useRefresh() {
  const qc = useQueryClient();
  return () => Promise.all([qc.invalidateQueries({ queryKey: queryKeys.branches }), qc.invalidateQueries({ queryKey: queryKeys.users })]);
}

export function useCreateBranch() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (values: BranchValues) => apiFetch<{ id: string }>('/api/admin/branches', { method: 'POST', body: values }),
    onSuccess: refresh,
  });
}

export function useUpdateBranch() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, values }: { id: string; values: BranchValues }) =>
      apiFetch<{ id: string }>(`/api/admin/branches/${id}`, { method: 'PATCH', body: values }),
    onSuccess: refresh,
  });
}
