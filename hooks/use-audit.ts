'use client';

import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/constants/query-keys';
import { apiFetch } from '@/lib/api-client';
import type { AuditList } from '@/types/audit';

const auditKey = (limit: number) => [...queryKeys.audit, limit] as const;

/** The most recent `limit` audit entries. `initial` is what the server page already loaded. */
export function useAuditLog(limit: number, initial?: AuditList) {
  return useQuery({
    queryKey: auditKey(limit),
    queryFn: () => apiFetch<AuditList>(`/api/admin/audit?limit=${limit}`),
    initialData: initial,
  });
}
