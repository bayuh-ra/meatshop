'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { z } from 'zod';
import { queryKeys } from '@/constants/query-keys';
import { apiFetch } from '@/lib/api-client';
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
