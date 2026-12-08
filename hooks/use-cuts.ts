'use client';

import type { z } from 'zod';
import { queryKeys } from '@/constants/query-keys';
import type { cutSchema, updateCutSchema } from '@/schema/cut';
import type { CutRow } from '@/types/cut';
import { createCrudHooks } from './create-crud-hooks';

type CutValues = z.input<typeof cutSchema>;
type UpdateCutValues = z.input<typeof updateCutSchema>;

export const {
  useList: useCuts,
  useCreate: useCreateCut,
  useUpdate: useUpdateCut,
  useRemove: useDeleteCut,
} = createCrudHooks<CutRow, CutValues, UpdateCutValues, { id: string; code: string }>({
  queryKey: queryKeys.cuts,
  url: '/api/admin/cuts',
  listField: 'cuts',
});
