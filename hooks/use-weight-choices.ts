'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/constants/query-keys';
import { apiFetch } from '@/lib/api-client';

const API = '/api/admin/weight-choices';

/** The shop's list of weights to tick from. */
export function useWeightChoices() {
  return useQuery({ queryKey: queryKeys.weightChoices, queryFn: async () => (await apiFetch<{ choices: number[] }>(API)).choices });
}

export function useSaveWeightChoices() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (choices: number[]) => (await apiFetch<{ choices: number[] }>(API, { method: 'PUT', body: { choices } })).choices,
    onSuccess: (choices) => qc.setQueryData(queryKeys.weightChoices, choices),
  });
}
