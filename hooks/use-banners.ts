'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/constants/query-keys';
import { apiFetch } from '@/lib/api-client';
import type { BannerRow } from '@/prisma/helper/banner';
import type { BannerCreate, BannerUpdate } from '@/schema/banners';

const API = '/api/admin/banners';

/** Every banner, for the admin list. Pass the server-rendered rows as initialData to avoid a flash. */
export function useBanners(initialData?: BannerRow[]) {
  return useQuery({
    queryKey: queryKeys.banners,
    queryFn: () => apiFetch<BannerRow[]>(API),
    initialData,
  });
}

export function useSaveBanner() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { id?: string } & (BannerCreate | BannerUpdate)) => {
      const { id, ...body } = input;
      return id
        ? apiFetch<{ id: string }>(`${API}/${id}`, { method: 'PATCH', body })
        : apiFetch<{ id: string }>(API, { method: 'POST', body });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.banners }),
  });
}

export function useDeleteBanner() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<{ id: string }>(`${API}/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.banners }),
  });
}

export function useReorderBanners() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (order: { id: string; sort: number }[]) =>
      apiFetch<{ count: number }>(`${API}/reorder`, { method: 'POST', body: { order } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.banners }),
  });
}
