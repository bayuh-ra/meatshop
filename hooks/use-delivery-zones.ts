'use client';

import { queryKeys } from '@/constants/query-keys';
import type { DeliveryZoneInput, UpdateDeliveryZoneInput } from '@/schema/delivery-zone';
import type { DeliveryZoneRow } from '@/types/delivery-zone';
import { createCrudHooks } from './create-crud-hooks';

export const {
  useList: useDeliveryZones,
  useCreate: useCreateDeliveryZone,
  useUpdate: useUpdateDeliveryZone,
} = createCrudHooks<DeliveryZoneRow, DeliveryZoneInput, UpdateDeliveryZoneInput>({
  queryKey: queryKeys.deliveryZones,
  url: '/api/admin/delivery-zones',
  listField: 'zones',
});
