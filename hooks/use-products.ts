'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { z } from 'zod';
import { queryKeys } from '@/constants/query-keys';
import { ApiError, apiFetch } from '@/lib/api-client';
import type { updateProductSchema } from '@/schema/product';
import type { ClassMap, ImportPreview, ImportResult, ProductRow } from '@/types/product';

type UpdateProductValues = z.input<typeof updateProductSchema>;

/** POST a multipart form; errors come back as ApiError like apiFetch. */
async function postForm<T>(url: string, form: FormData): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { method: 'POST', body: form });
  } catch {
    throw new ApiError(0, 'NETWORK', 'Could not reach the server. Check your connection and try again.');
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string; message?: string; fields?: Record<string, string[]> };
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'ERROR', data.message, data.fields);
  return data;
}

function useRefresh() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: queryKeys.products });
}

export function useProducts(initial?: ProductRow[]) {
  return useQuery({
    queryKey: queryKeys.products,
    queryFn: async () => (await apiFetch<{ products: ProductRow[] }>('/api/admin/products')).products,
    initialData: initial,
  });
}

export function useUpdateProduct() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, values }: { id: string; values: UpdateProductValues }) =>
      apiFetch<{ id: string }>(`/api/admin/products/${id}`, { method: 'PATCH', body: values }),
    onSuccess: refresh,
  });
}

export function useSetOnline() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, branchId, online }: { id: string; branchId: string; online: boolean }) =>
      apiFetch<{ ok: true }>(`/api/admin/products/${id}/branches/${branchId}`, { method: 'PATCH', body: { online } }),
    onSuccess: refresh,
  });
}

export function useProductPhotos(id: string) {
  const refresh = useRefresh();
  const base = `/api/admin/products/${id}/photos`;
  return {
    add: useMutation({
      mutationFn: (file: File) => {
        const fd = new FormData();
        fd.append('file', file);
        return postForm<{ id: string }>(base, fd);
      },
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (photoId: string) => apiFetch<{ ok: true }>(`${base}?photoId=${photoId}`, { method: 'DELETE' }),
      onSuccess: refresh,
    }),
    reorder: useMutation({
      mutationFn: (ids: string[]) => apiFetch<{ ok: true }>(base, { method: 'PUT', body: { ids } }),
      onSuccess: refresh,
    }),
  };
}

export function usePreviewImport() {
  return useMutation({
    mutationFn: (file: File) => {
      const fd = new FormData();
      fd.append('file', file);
      return postForm<ImportPreview>('/api/admin/products/import/preview', fd);
    },
  });
}

export function useSaveClassMaps() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (maps: ClassMap[]) => apiFetch<{ ok: true; created: number }>('/api/admin/pos-class-maps', { method: 'PUT', body: { maps } }),
    // New categories may have been made from iBS classes.
    onSuccess: ({ created }) => (created ? qc.invalidateQueries({ queryKey: queryKeys.categories }) : undefined),
  });
}

export function useConfirmImport() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ file, fileHash }: { file: File; fileHash: string }) => {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('fileHash', fileHash);
      return postForm<ImportResult>('/api/admin/products/import/confirm', fd);
    },
    onSuccess: refresh,
  });
}
