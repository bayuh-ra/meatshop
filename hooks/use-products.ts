'use client';

import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { z } from 'zod';
import { queryKeys } from '@/constants/query-keys';
import { ApiError, apiFetch } from '@/lib/api-client';
import type { ImportRowInput, createProductSchema, updateProductSchema } from '@/schema/product';
import type { ImportPreview, ImportResult, OnlineManyResult, ProductDetailRow, ProductRow } from '@/types/product';

type UpdateProductValues = z.input<typeof updateProductSchema>;
export type CreateProductValues = z.input<typeof createProductSchema>;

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

/** A product change also shows in Price Lists and Inventory. */
const refreshAll = (qc: QueryClient) =>
  Promise.all([queryKeys.products, queryKeys.pricing, queryKeys.inventory].map((queryKey) => qc.invalidateQueries({ queryKey })));

function useRefresh() {
  const qc = useQueryClient();
  return () => refreshAll(qc);
}

export function useProducts(initial?: ProductRow[]) {
  return useQuery({
    queryKey: queryKeys.products,
    queryFn: async () => (await apiFetch<{ products: ProductRow[] }>('/api/admin/products')).products,
    initialData: initial,
  });
}

/** One product. Not kept after leaving its page, so opening it again never shows an old copy. */
export function useProduct(initial: ProductDetailRow) {
  return useQuery({
    queryKey: [...queryKeys.products, initial.id],
    queryFn: async () => (await apiFetch<{ product: ProductDetailRow }>(`/api/admin/products/${initial.id}`)).product,
    initialData: initial,
    gcTime: 0,
  });
}

export function useCreateProduct() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (values: CreateProductValues) => apiFetch<{ id: string; sku: string }>('/api/admin/products', { method: 'POST', body: values }),
    onSuccess: refresh,
  });
}

export function useDeleteProduct() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<{ id: string }>(`/api/admin/products/${id}`, { method: 'DELETE' }),
    // The open page still shows this product, so only the lists are refreshed, not the product itself.
    onSuccess: ({ id }) => {
      qc.setQueryData<ProductRow[]>(queryKeys.products, (cur) => cur?.filter((p) => p.id !== id));
      for (const queryKey of [queryKeys.pricing, queryKeys.inventory]) void qc.invalidateQueries({ queryKey });
      void qc.invalidateQueries({ queryKey: queryKeys.products, exact: true });
    },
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

/** Show or hide many products at one branch. */
export function useSetOnlineMany() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (body: { ids: string[]; branchId: string; online: boolean }) => apiFetch<OnlineManyResult>('/api/admin/products/online', { method: 'PATCH', body }),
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

export function useConfirmImport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ file, fileHash, rows }: { file: File; fileHash: string; rows: ImportRowInput[] }) => {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('fileHash', fileHash);
      fd.append('rows', JSON.stringify(rows));
      return postForm<ImportResult>('/api/admin/products/import/confirm', fd);
    },
    // An import can also create categories.
    onSuccess: () => Promise.all([refreshAll(qc), qc.invalidateQueries({ queryKey: queryKeys.categories })]),
  });
}
