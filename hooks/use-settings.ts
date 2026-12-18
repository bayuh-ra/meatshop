'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/constants/query-keys';
import { apiFetch } from '@/lib/api-client';
import type { SettingsView } from '@/services/settings';

const API = '/api/admin/settings';

/** The settings list for a scope. Pass a branchId for that branch's view, or null for the global defaults. */
export function useSettings(branchId: string | null) {
  const qs = branchId ? `?branchId=${encodeURIComponent(branchId)}` : '';
  return useQuery({
    queryKey: [...queryKeys.settings, branchId ?? 'global'] as const,
    queryFn: () => apiFetch<SettingsView>(`${API}${qs}`),
  });
}

export function useSaveSetting() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { key: string; value: unknown; branchId: string | null }) =>
      apiFetch<{ key: string }>(API, { method: 'PATCH', body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.settings }),
  });
}

export function useResetSetting() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { key: string; branchId: string }) =>
      apiFetch<{ key: string }>(API, { method: 'PATCH', body: { ...input, reset: true } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.settings }),
  });
}
