'use client';

import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';

type Options = {
  /** Query key of the list, from constants/query-keys.ts. */
  queryKey: QueryKey;
  /** API base, e.g. '/api/admin/branches'. Item routes are `${url}/${id}`. */
  url: string;
  /** Field the GET answer holds the list in, e.g. 'branches' for { branches: [...] }. */
  listField: string;
  /** Other lists that show this data and must refresh after a change. */
  alsoRefresh?: QueryKey[];
};

/**
 * List, add, edit and delete hooks for one API resource.
 * Usage: export const { useList: useBranches, useCreate: useCreateBranch } = createCrudHooks<BranchRow, BranchValues>({...})
 */
export function createCrudHooks<Row, CreateValues, UpdateValues = CreateValues, CreateResult extends { id: string } = { id: string }>({ queryKey, url, listField, alsoRefresh = [] }: Options) {
  function useRefresh() {
    const qc = useQueryClient();
    return () => Promise.all([queryKey, ...alsoRefresh].map((key) => qc.invalidateQueries({ queryKey: key })));
  }

  return {
    /** The list. `initial` is what the server page already loaded. */
    useList(initial?: Row[]) {
      return useQuery({
        queryKey,
        queryFn: async () => (await apiFetch<Record<string, Row[]>>(url))[listField],
        initialData: initial,
      });
    },

    useCreate() {
      const refresh = useRefresh();
      return useMutation({
        mutationFn: (values: CreateValues) => apiFetch<CreateResult>(url, { method: 'POST', body: values }),
        onSuccess: refresh,
      });
    },

    useUpdate() {
      const refresh = useRefresh();
      return useMutation({
        mutationFn: ({ id, values }: { id: string; values: UpdateValues }) =>
          apiFetch<{ id: string }>(`${url}/${id}`, { method: 'PATCH', body: values }),
        onSuccess: refresh,
      });
    },

    useRemove() {
      const refresh = useRefresh();
      return useMutation({
        mutationFn: (id: string) => apiFetch<{ id: string }>(`${url}/${id}`, { method: 'DELETE' }),
        onSuccess: refresh,
      });
    },
  };
}
