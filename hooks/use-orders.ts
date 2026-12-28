'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/constants/query-keys';
import { apiFetch } from '@/lib/api-client';
import { isOpenOrder } from '@/lib/orders/cancel-window';
import type { OrderRow } from '@/prisma/helper/order';
import type { OrderStatus } from '@/prisma/generated/enums';
import type { CancelReason, OrderTransitionInput, PlaceOrderInput } from '@/schema/orders';
import type { CustomerOrder } from '@/types/customer-order';

// ---- Customer ----

/** Place an order from the cart. Totals are computed server-side; the body carries no prices. */
export function usePlaceOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: PlaceOrderInput) => apiFetch<{ order: CustomerOrder }>('/api/orders', { method: 'POST', body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.myOrders }),
  });
}

/** The logged-in customer's own orders, newest first. */
export function useMyOrders() {
  return useQuery({
    queryKey: queryKeys.myOrders,
    queryFn: () => apiFetch<{ orders: CustomerOrder[] }>('/api/orders').then((r) => r.orders),
  });
}

/** One of the customer's own orders, asked again every 15 seconds while something can still happen to it. */
export function useMyOrder(id: string) {
  return useQuery({
    queryKey: [...queryKeys.myOrders, id],
    queryFn: () => apiFetch<{ order: CustomerOrder }>(`/api/orders/${id}`).then((r) => r.order),
    enabled: !!id,
    refetchInterval: (query) => (query.state.data && isOpenOrder(query.state.data.status) ? 15_000 : false),
  });
}

/** Cancel one's own order. A refusal also refreshes, since the shop may have moved the order on. */
export function useCancelMyOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: CancelReason }) =>
      apiFetch<{ order: CustomerOrder }>(`/api/orders/${id}/cancel`, { method: 'POST', body: { reason } }),
    onSettled: () => qc.invalidateQueries({ queryKey: queryKeys.myOrders }),
  });
}

export type { CustomerOrder };

// ---- Admin (staff) ----
export type OrderTransition = OrderTransitionInput['to'];
export type { OrderRow, OrderStatus };

/** Staff order list, optionally filtered by status/branch. */
export function useOrders(filter?: { status?: OrderStatus; branchId?: string }, initialData?: OrderRow[], refetchInterval?: number, enabled = true) {
  const params = new URLSearchParams();
  if (filter?.status) params.set('status', filter.status);
  if (filter?.branchId) params.set('branchId', filter.branchId);
  const qs = params.toString();
  return useQuery({
    queryKey: [...queryKeys.orders, filter ?? {}],
    queryFn: () => apiFetch<{ orders: OrderRow[] }>(`/api/admin/orders${qs ? `?${qs}` : ''}`).then((r) => r.orders),
    initialData,
    refetchInterval,
    enabled,
  });
}

/** One order's detail for staff. */
export function useOrder(id: string, refetchInterval?: number) {
  return useQuery({
    queryKey: [...queryKeys.orders, id],
    queryFn: () => apiFetch<{ order: OrderRow }>(`/api/admin/orders/${id}`).then((r) => r.order),
    enabled: !!id,
    refetchInterval,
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
