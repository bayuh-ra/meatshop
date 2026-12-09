'use client';

import type { z } from 'zod';
import { queryKeys } from '@/constants/query-keys';
import type { supplierSchema } from '@/schema/supplier';
import type { SupplierRow } from '@/types/supplier';
import { createCrudHooks } from './create-crud-hooks';

type SupplierValues = z.input<typeof supplierSchema>;

export const {
  useList: useSuppliers,
  useCreate: useCreateSupplier,
  useUpdate: useUpdateSupplier,
} = createCrudHooks<SupplierRow, SupplierValues, SupplierValues, { id: string; code: string }>({
  queryKey: queryKeys.suppliers,
  url: '/api/admin/suppliers',
  listField: 'suppliers',
});
