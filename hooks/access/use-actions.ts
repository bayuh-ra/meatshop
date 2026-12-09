'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { z } from 'zod';
import { apiFetch } from '@/lib/api-client';
import { queryKeys } from '@/constants/query-keys';
import type { actionSchema } from '@/schema/access';
import type { ActionRow } from '@/types/access';

/** The actions list. `initial` is what the server page already loaded. */
export function useActions(initial?: ActionRow[]) {
  return useQuery({
    queryKey: queryKeys.actions,
    queryFn: async () => (await apiFetch<{ actions: ActionRow[] }>('/api/admin/actions')).actions,
    initialData: initial,
  });
}

export function useCreateAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (values: z.input<typeof actionSchema>) => apiFetch<{ id: string }>('/api/admin/actions', { method: 'POST', body: values }),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.actions }),
  });
}

export function useDeleteAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<{ id: string }>(`/api/admin/actions/${id}`, { method: 'DELETE' }),
    // The permissions grid lists actions too.
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: queryKeys.actions }), qc.invalidateQueries({ queryKey: queryKeys.permissions })]),
  });
}
