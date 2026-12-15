'use client';

import type { z } from 'zod';
import { queryKeys } from '@/constants/query-keys';
import type { branchSchema, locationSchema, updateLocationSchema } from '@/schema/branch';
import type { BranchRow } from '@/types/branch';
import { createCrudHooks } from './create-crud-hooks';

type BranchValues = z.input<typeof branchSchema>;

export const {
  useList: useBranches,
  useCreate: useCreateBranch,
  useUpdate: useUpdateBranch,
} = createCrudHooks<BranchRow, BranchValues>({
  queryKey: queryKeys.branches,
  url: '/api/admin/branches',
  listField: 'branches',
  // Add user lists branches too.
  alsoRefresh: [queryKeys.users],
});

/** Locations are in the branches list, so only adding and editing are separate. */
export const { useCreate: useCreateLocation, useUpdate: useUpdateLocation } = createCrudHooks<BranchRow, z.input<typeof locationSchema>, z.input<typeof updateLocationSchema>>({
  queryKey: queryKeys.branches,
  url: '/api/admin/locations',
  listField: 'branches',
  alsoRefresh: [queryKeys.users, queryKeys.inventory],
});
