'use client';

import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { queryKeys } from '@/constants/query-keys';
import type { MyAccount } from '@/types/customer';

/** The logged-in customer's details. Keyed by user, so the next login never sees the last one's data. */
export function useMyAccount(userId: string | undefined) {
  return useQuery({
    queryKey: [...queryKeys.myAccount, userId],
    queryFn: async () => (await apiFetch<{ account: MyAccount }>('/api/account/me')).account,
    enabled: !!userId,
  });
}
