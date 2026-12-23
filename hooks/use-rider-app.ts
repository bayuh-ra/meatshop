'use client';

// The rider app's data: everything comes from /api/rider/*, scoped to the logged-in rider on the server.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/constants/query-keys';
import { ApiError, apiFetch } from '@/lib/api-client';
import type { RiderMeInput } from '@/schema/rider-app';
import type { RiderEarnings, RiderJob, RiderMe } from '@/types/rider-app';

const keys = {
  me: [...queryKeys.riderApp, 'me'],
  jobs: [...queryKeys.riderApp, 'jobs'],
  job: (id: string) => [...queryKeys.riderApp, 'job', id],
  earnings: [...queryKeys.riderApp, 'earnings'],
};

/** Offers and re-assignments come from dispatch, so the job screens poll. */
const POLL_MS = 15_000;

export function useRiderMe(initial: RiderMe) {
  return useQuery({
    queryKey: keys.me,
    queryFn: async () => (await apiFetch<{ rider: RiderMe }>('/api/rider/me')).rider,
    initialData: initial,
  });
}

export function useRiderJobs() {
  return useQuery({
    queryKey: keys.jobs,
    queryFn: async () => (await apiFetch<{ jobs: RiderJob[] }>('/api/rider/jobs')).jobs,
    refetchInterval: POLL_MS,
  });
}

export function useRiderJob(id: string) {
  return useQuery({
    queryKey: keys.job(id),
    queryFn: async () => (await apiFetch<{ job: RiderJob }>(`/api/rider/orders/${id}`)).job,
    refetchInterval: POLL_MS,
    retry: false,
  });
}

export function useRiderEarnings() {
  return useQuery({
    queryKey: keys.earnings,
    queryFn: async () => (await apiFetch<{ earnings: RiderEarnings }>('/api/rider/earnings')).earnings,
  });
}

/** Any action can change the job lists and earnings, so all rider data is refreshed (also after a refusal). */
function useRefresh() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: queryKeys.riderApp });
}

export function useUpdateRiderMe() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (values: RiderMeInput) => apiFetch<{ rider: RiderMe }>('/api/rider/me', { method: 'PATCH', body: values }),
    onSettled: refresh,
  });
}

export function useJobAction() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, action, body }: { id: string; action: 'accept' | 'decline' | 'pickup' | 'fail'; body?: { reason: string } }) =>
      apiFetch<{ ok: true }>(`/api/rider/orders/${id}/${action}`, { method: 'POST', body }),
    onSettled: refresh,
  });
}

/** Proof of delivery is multipart (it carries the photo or signature). */
export function useDeliver() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async ({ id, form }: { id: string; form: FormData }) => {
      let res: Response;
      try {
        res = await fetch(`/api/rider/orders/${id}/proof`, { method: 'POST', body: form });
      } catch {
        throw new ApiError(0, 'NETWORK', 'Could not reach the server. Check your connection and try again.');
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string; fields?: Record<string, string[]> };
      if (!res.ok) throw new ApiError(res.status, data.error ?? 'ERROR', data.message, data.fields);
    },
    onSettled: refresh,
  });
}

/** A message fit to show the rider, including the server's reason for refusing a field. */
export function riderErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.fields) return Object.values(err.fields).flat()[0] ?? 'Please check what you entered.';
    if (err.message !== err.code) return err.message;
  }
  return 'Something went wrong. Please try again.';
}
