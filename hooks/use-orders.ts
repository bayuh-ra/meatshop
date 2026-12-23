'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/constants/query-keys';
import { apiFetch } from '@/lib/api-client';
import type { OrderRow } from '@/prisma/helper/order';
import type { OrderStatus } from '@/prisma/generated/enums';
import type { OrderTransitionInput, PlaceOrderInput } from '@/schema/orders';

// ---- Customer ----

/** Place an order from the cart. Totals are computed server-side; the body carries no prices. */
export function usePlaceOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: PlaceOrderInput) => apiFetch<{ order: OrderRow }>('/api/orders', { method: 'POST', body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.myOrders }),
  });
}

/** The logged-in customer's own orders, newest first. */
export function useMyOrders(initialData?: OrderRow[]) {
  return useQuery({
    queryKey: queryKeys.myOrders,
    queryFn: () => apiFetch<{ orders: OrderRow[] }>('/api/orders').then((r) => r.orders),
    initialData,
  });
}

/** One of the customer's own orders. */
export function useMyOrder(id: string) {
  return useQuery({
    queryKey: [...queryKeys.myOrders, id],
    queryFn: () => apiFetch<{ order: OrderRow }>(`/api/orders/${id}`).then((r) => r.order),
    enabled: !!id,
  });
}

// ---- Admin (staff) ----
export type OrderTransition = OrderTransitionInput['to'];
export type { OrderRow, OrderStatus };

/** Staff order list, optionally filtered by status/branch. */
export function useOrders(filter?: { status?: OrderStatus; branchId?: string }, initialData?: OrderRow[], refetchInterval?: number) {
  const params = new URLSearchParams();
  if (filter?.status) params.set('status', filter.status);
  if (filter?.branchId) params.set('branchId', filter.branchId);
  const qs = params.toString();
  return useQuery({
    queryKey: [...queryKeys.orders, filter ?? {}],
    queryFn: () => apiFetch<{ orders: OrderRow[] }>(`/api/admin/orders${qs ? `?${qs}` : ''}`).then((r) => r.orders),
    initialData,
    refetchInterval,
  });
}

/** One order's detail for staff. */
export function useOrder(id: string) {
  return useQuery({
    queryKey: [...queryKeys.orders, id],
    queryFn: () => apiFetch<{ order: OrderRow }>(`/api/admin/orders/${id}`).then((r) => r.order),
    enabled: !!id,
  });
}

/** Move an order along the lifecycle. A refused move also refreshes, since someone else may have changed it. */
export function useTransitionOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; to: OrderTransition; reason?: string }) =>
      apiFetch<{ order: OrderRow }>(`/api/admin/orders/${input.id}/transition`, { method: 'POST', body: { to: input.to, reason: input.reason } }),
    onSettled: () => qc.invalidateQueries({ queryKey: queryKeys.orders }),
  });
}
