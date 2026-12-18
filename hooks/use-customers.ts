'use client';

import type { z } from 'zod';
import { queryKeys } from '@/constants/query-keys';
import type { customerStatusSchema } from '@/schema/customer';
import type { CustomerRow } from '@/types/customer';
import { createCrudHooks } from './create-crud-hooks';

type StatusValues = z.input<typeof customerStatusSchema>;

// Customers are never created or deleted here; only the status changes (useUpdate).
export const { useList: useCustomers, useUpdate: useSetCustomerStatus } = createCrudHooks<CustomerRow, StatusValues, StatusValues>({
  queryKey: queryKeys.customers,
  url: '/api/admin/customers',
  listField: 'customers',
});
