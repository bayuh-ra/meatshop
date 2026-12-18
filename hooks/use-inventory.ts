'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/constants/query-keys';
import { apiFetch } from '@/lib/api-client';
import type {
  AdjustInput,
  CountLineInput,
  MovementsQuery,
  ReceiveInput,
  ReorderPointInput,
  TransferInput,
  ReceiveFromLocationInput,
  WriteOffInput,
} from '@/schema/inventory';
import type {
  BatchRow,
  CountDetail,
  CountRow,
  MovementRow,
  ReceivingDetail,
  ReceivingRow,
  ReceivingStatus,
  ReceivingSupplier,
  StockRow,
  TransferAction,
  TransferBranch,
  TransferRow,
  TransferStatus,
} from '@/types/inventory';

const levelsKey = (branchId: string) => [...queryKeys.inventory, 'levels', branchId] as const;
const batchesKey = (branchProductId: string) => [...queryKeys.inventory, 'batches', branchProductId] as const;
const movementsKey = (q: MovementsQuery) => [...queryKeys.inventory, 'movements', q] as const;

/** Refreshes every inventory list (levels, batches, movements). Also used after a 409. */
export function useRefreshInventory() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: queryKeys.inventory });
}

/** `initial` is the server's list for `branchId` (only used when it is that branch's). */
export function useStockLevels(branchId: string, initial?: { branchId: string; rows: StockRow[] }) {
  return useQuery({
    queryKey: levelsKey(branchId),
    queryFn: async () =>
      (await apiFetch<{ rows: StockRow[] }>(`/api/admin/inventory/levels?branchId=${encodeURIComponent(branchId)}`)).rows,
    initialData: initial?.branchId === branchId ? initial.rows : undefined,
  });
}

export function useBatches(branchProductId: string | null) {
  return useQuery({
    queryKey: batchesKey(branchProductId ?? ''),
    queryFn: async () =>
      (await apiFetch<{ batches: BatchRow[] }>(`/api/admin/inventory/batches?branchProductId=${encodeURIComponent(branchProductId!)}`))
        .batches,
    enabled: !!branchProductId,
  });
}

export function useMovements(q: MovementsQuery) {
  return useQuery({
    queryKey: movementsKey(q),
    queryFn: async () => {
      const sp = new URLSearchParams({ branchId: q.branchId });
      if (q.type) sp.set('type', q.type);
      if (q.from) sp.set('from', q.from);
      if (q.to) sp.set('to', q.to);
      if (q.q) sp.set('q', q.q);
      if (q.hideSales) sp.set('hideSales', 'true');
      return (await apiFetch<{ movements: MovementRow[] }>(`/api/admin/inventory/movements?${sp}`)).movements;
    },
  });
}

export function useAdjustStock() {
  const refresh = useRefreshInventory();
  return useMutation({
    mutationFn: (input: AdjustInput) =>
      apiFetch<{ branchProductId: string }>('/api/admin/inventory/adjust', { method: 'POST', body: input }),
    onSuccess: refresh,
  });
}

export function useWriteOffExpired() {
  const refresh = useRefreshInventory();
  return useMutation({
    mutationFn: (input: WriteOffInput) => apiFetch<{ quantity: number }>('/api/admin/inventory/write-off', { method: 'POST', body: input }),
    onSuccess: refresh,
  });
}

export function useSetReorderPoint() {
  const refresh = useRefreshInventory();
  return useMutation({
    mutationFn: (input: ReorderPointInput) =>
      apiFetch<{ branchProductId: string }>('/api/admin/inventory/reorder-point', { method: 'PATCH', body: input }),
    onSuccess: refresh,
  });
}

export function useReceivings(branchId: string) {
  return useQuery({
    queryKey: [...queryKeys.inventory, 'receivings', branchId] as const,
    queryFn: () =>
      apiFetch<{ receivings: ReceivingRow[]; awaiting: ReceivingRow[]; suppliers: ReceivingSupplier[]; limitCents: number }>(
        `/api/admin/inventory/receivings?branchId=${encodeURIComponent(branchId)}`,
      ),
  });
}

/** One receiving with its product lines; off while `id` is null. */
export function useReceiving(id: string | null) {
  return useQuery({
    queryKey: [...queryKeys.inventory, 'receiving', id ?? ''] as const,
    queryFn: () => apiFetch<ReceivingDetail>(`/api/admin/inventory/receivings/${encodeURIComponent(id!)}`),
    enabled: !!id,
  });
}

export function useReceiveStock() {
  const refresh = useRefreshInventory();
  return useMutation({
    mutationFn: (input: ReceiveInput) =>
      apiFetch<{ id: string; number: string; status: ReceivingStatus }>('/api/admin/inventory/receivings', { method: 'POST', body: input }),
    onSuccess: refresh,
  });
}

const receivingUrl = (id: string, step: 'approve' | 'reject') => `/api/admin/inventory/receivings/${encodeURIComponent(id)}/${step}`;

/** Adds a waiting delivery's stock. Refreshes every inventory list, also after a 409 (someone else decided first). */
export function useApproveReceiving() {
  const refresh = useRefreshInventory();
  return useMutation({
    mutationFn: (id: string) => apiFetch<{ id: string; status: 'posted' }>(receivingUrl(id, 'approve'), { method: 'POST' }),
    onSettled: refresh,
  });
}

export function useRejectReceiving() {
  const refresh = useRefreshInventory();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      apiFetch<{ id: string; status: 'rejected' }>(receivingUrl(id, 'reject'), { method: 'POST', body: { reason } }),
    onSettled: refresh,
  });
}

// ---- Physical count ----

export function useCounts(branchId: string) {
  return useQuery({
    queryKey: [...queryKeys.inventory, 'counts', branchId] as const,
    queryFn: async () =>
      (await apiFetch<{ counts: CountRow[] }>(`/api/admin/inventory/physical-counts?branchId=${encodeURIComponent(branchId)}`)).counts,
  });
}

export function useCount(id: string | null) {
  return useQuery({
    queryKey: [...queryKeys.inventory, 'count', id ?? ''] as const,
    queryFn: () => apiFetch<CountDetail>(`/api/admin/inventory/physical-counts/${encodeURIComponent(id!)}`),
    enabled: !!id,
  });
}

export function useStartCount() {
  const refresh = useRefreshInventory();
  return useMutation({
    mutationFn: (branchId: string) =>
      apiFetch<{ id: string }>('/api/admin/inventory/physical-counts', { method: 'POST', body: { branchId } }),
    onSuccess: refresh,
  });
}

export function useSaveCountLines() {
  const refresh = useRefreshInventory();
  return useMutation({
    mutationFn: ({ id, lines }: { id: string; lines: CountLineInput[] }) =>
      apiFetch<{ id: string }>(`/api/admin/inventory/physical-counts/${encodeURIComponent(id)}`, { method: 'PATCH', body: { lines } }),
    onSuccess: refresh,
  });
}

export function useCompleteCount() {
  const refresh = useRefreshInventory();
  return useMutation({
    mutationFn: ({ id, lines }: { id: string; lines: CountLineInput[] }) =>
      apiFetch<{ id: string; corrections: number }>(`/api/admin/inventory/physical-counts/${encodeURIComponent(id)}/complete`, {
        method: 'POST',
        body: { lines },
      }),
    onSuccess: refresh,
    // Stock may have changed under the count (e.g. its last open batch expired): reload it so the lines are current.
    onError: refresh,
  });
}

// ---- Transfers ----

export function useTransfers(branchId: string) {
  return useQuery({
    queryKey: [...queryKeys.inventory, 'transfers', branchId] as const,
    queryFn: () =>
      apiFetch<{ transfers: TransferRow[]; branches: TransferBranch[] }>(
        `/api/admin/inventory/transfers?branchId=${encodeURIComponent(branchId)}`,
      ),
  });
}

export function useCreateTransfer() {
  const refresh = useRefreshInventory();
  return useMutation({
    mutationFn: (input: TransferInput) =>
      apiFetch<{ id: string; number: string; status: TransferStatus }>('/api/admin/inventory/transfers', { method: 'POST', body: input }),
    onSuccess: refresh,
  });
}

export function useTransferAction() {
  const refresh = useRefreshInventory();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: TransferAction }) =>
      apiFetch<{ id: string; status: TransferStatus }>(`/api/admin/inventory/transfers/${encodeURIComponent(id)}`, {
        method: 'POST',
        body: { action },
      }),
    onSuccess: refresh,
    // Another user may have acted first (409): reload so the list shows the current status.
    onError: refresh,
  });
}

/** Records what arrived from a location (a request nobody there can send in the app). */
export function useReceiveFromLocation() {
  const refresh = useRefreshInventory();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: ReceiveFromLocationInput }) =>
      apiFetch<{ id: string; status: TransferStatus }>(`/api/admin/inventory/transfers/${encodeURIComponent(id)}/receive`, {
        method: 'POST',
        body: input,
      }),
    onSuccess: refresh,
    onError: refresh,
  });
}
