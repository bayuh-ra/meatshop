'use client';

import type { z } from 'zod';
import { queryKeys } from '@/constants/query-keys';
import type { riderSchema, updateRiderSchema } from '@/schema/rider';
import type { RiderRow } from '@/types/rider';
import { createCrudHooks } from './create-crud-hooks';

export const {
  useList: useRiders,
  useCreate: useCreateRider,
  useUpdate: useUpdateRider,
} = createCrudHooks<RiderRow, z.input<typeof riderSchema>, z.input<typeof updateRiderSchema>>({
  queryKey: queryKeys.riders,
  url: '/api/admin/riders',
  listField: 'riders',
  alsoRefresh: [queryKeys.users],
});
