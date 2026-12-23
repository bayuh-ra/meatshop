'use client';

import { queryKeys } from '@/constants/query-keys';
import type { CustomerAddressInput } from '@/schema/customer-address';
import type { SavedCustomerAddress } from '@/types/customer-address';
import { createCrudHooks } from './create-crud-hooks';

/** The logged-in customer's saved addresses. The account query shows them too, so it refreshes with each change. */
export const {
  useList: useAddresses,
  useCreate: useCreateAddress,
  useUpdate: useUpdateAddress,
  useRemove: useDeleteAddress,
} = createCrudHooks<SavedCustomerAddress, CustomerAddressInput, CustomerAddressInput | { isDefault: true }>({
  queryKey: queryKeys.addresses,
  url: '/api/account/addresses',
  listField: 'addresses',
  alsoRefresh: [queryKeys.myAccount],
});
