'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { z } from 'zod';
import { queryKeys } from '@/constants/query-keys';
import { ApiError, apiFetch } from '@/lib/api-client';
import type { categorySchema, MoveDirection, updateCategorySchema } from '@/schema/category';
import type { CategoryRow } from '@/types/category';
import { createCrudHooks } from './create-crud-hooks';

type CategoryValues = z.input<typeof categorySchema>;
type UpdateCategoryValues = z.input<typeof updateCategorySchema>;

const URL = '/api/admin/categories';

export const {
  useList: useCategories,
  useCreate: useCreateCategory,
  useUpdate: useUpdateCategory,
  useRemove: useDeleteCategory,
} = createCrudHooks<CategoryRow, CategoryValues, UpdateCategoryValues, { id: string; code: string }>({
  queryKey: queryKeys.categories,
  url: URL,
  listField: 'categories',
});

/** Up/down arrows. */
export function useMoveCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, direction }: { id: string; direction: MoveDirection }) =>
      apiFetch<{ id: string }>(`${URL}/${id}/move`, { method: 'POST', body: { direction } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.categories }),
  });
}

/** Uploads a cover photo; the form then saves the returned key with the category. */
export function useUploadCategoryPhoto() {
  return useMutation({
    mutationFn: async (file: File): Promise<{ key: string; url: string }> => {
      const body = new FormData();
      body.append('file', file);
      let res: Response;
      try {
        res = await fetch(`${URL}/photo`, { method: 'POST', body });
      } catch {
        throw new ApiError(0, 'NETWORK', 'Could not reach the server. Check your connection and try again.');
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string; fields?: Record<string, string[]> };
      if (!res.ok) throw new ApiError(res.status, data.error ?? 'ERROR', data.message, data.fields);
      return data as { key: string; url: string };
    },
  });
}
