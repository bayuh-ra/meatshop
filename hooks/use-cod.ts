'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/constants/query-keys';
import { apiFetch } from '@/lib/api-client';
import type { CodRemittanceInput, PayoutWeek } from '@/schema/cod';
import type { CodOrder, CodOverview, PayoutStatement } from '@/types/cod';

const URL = '/api/admin/cod-remittances';

/** Who is holding COD cash, and what was handed over today. Pass false for staff who may not see cash figures. */
export function useCodOverview(enabled = true) {
  return useQuery({ queryKey: [...queryKeys.cod, 'overview'], queryFn: () => apiFetch<CodOverview>(URL), enabled });
}

/** One rider's unsettled COD orders. */
export function useRiderCod(riderId: string) {
  return useQuery({
    queryKey: [...queryKeys.cod, 'rider', riderId],
    queryFn: async () => (await apiFetch<{ orders: CodOrder[] }>(`${URL}?riderId=${riderId}`)).orders,
  });
}

export function usePayoutStatement(week: PayoutWeek) {
  return useQuery({
    queryKey: [...queryKeys.cod, 'payouts', week],
    queryFn: async () => (await apiFetch<{ statement: PayoutStatement }>(`${URL}?week=${week}`)).statement,
  });
}

export function useCreateCodRemittance() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (values: CodRemittanceInput) => apiFetch<{ id: string }>(URL, { method: 'POST', body: values }),
    // Also after an error: a conflict means the list on screen is stale.
    // A remittance also marks its orders paid.
    onSettled: () => Promise.all([queryKeys.cod, queryKeys.orders].map((queryKey) => qc.invalidateQueries({ queryKey }))),
  });
}
