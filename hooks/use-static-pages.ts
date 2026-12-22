'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/constants/query-keys';
import { apiFetch } from '@/lib/api-client';
import type { PageRow } from '@/prisma/helper/page';
import type { PageUpdateInput } from '@/schema/pages';

const API = '/api/admin/pages';

/** Every static page, for the admin list. Pass the server-rendered rows as initialData to avoid a flash. */
export function useStaticPages(initialData?: PageRow[]) {
  return useQuery({
    queryKey: queryKeys.pages,
    queryFn: () => apiFetch<PageRow[]>(API),
    initialData,
  });
}

/** Save a page's working copy. Does not bump the version or require re-acceptance. */
export function useSavePage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { slug: string } & PageUpdateInput) => {
      const { slug, ...body } = input;
      return apiFetch<PageRow>(`${API}/${slug}`, { method: 'PATCH', body });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.pages }),
  });
}

/** Publish a new version — required pages ask customers to re-accept on next open. */
export function usePublishPage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (slug: string) => apiFetch<{ version: number }>(`${API}/${slug}/publish`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.pages }),
  });
}
