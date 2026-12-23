'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/constants/query-keys';
import { apiFetch } from '@/lib/api-client';
import type { OpeningDay, OpeningHoursInput } from '@/schema/opening-hours';

const url = (branchId: string) => `/api/admin/branches/${branchId}/hours`;

/** A branch's week; empty while none has been saved. */
export function useOpeningHours(branchId: string) {
  return useQuery({
    queryKey: [...queryKeys.openingHours, branchId],
    queryFn: async () => (await apiFetch<{ days: OpeningDay[] }>(url(branchId))).days,
  });
}

export function useSaveOpeningHours(branchId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: OpeningHoursInput) => apiFetch<{ days: OpeningDay[] }>(url(branchId), { method: 'PUT', body: input }),
    onSuccess: () => Promise.all([queryKeys.openingHours, queryKeys.slots].map((queryKey) => qc.invalidateQueries({ queryKey }))),
  });
}
