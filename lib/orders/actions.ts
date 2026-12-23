// Which buttons staff get on an order. The server enforces the same rules (lib/orders/transitions.ts
// and services/orders.ts); this only keeps the screens from offering a move that would be refused.
import type { Fulfillment, OrderStatus } from '../../prisma/generated/enums';
import { canTransition } from './transitions';

export type OrderActionKey = 'confirm' | 'ready' | 'assign' | 'out_for_delivery' | 'delivered' | 'failed' | 'collected' | 'cancel';
export type OrderAction = { key: OrderActionKey; label: string; disabled?: boolean; danger?: boolean };

export function orderActions({ status, fulfillment, riderId }: { status: OrderStatus; fulfillment: Fulfillment; riderId: string | null }): OrderAction[] {
  const delivery = fulfillment === 'delivery';
  const out: OrderAction[] = [];
  if (status === 'placed') out.push({ key: 'confirm', label: 'Confirm' });
  if (status === 'confirmed') out.push({ key: 'ready', label: 'Mark ready' });
  // At `ready` the first rider wins, so there is nothing to reassign until a delivery fails.
  if (delivery && ((status === 'ready' && !riderId) || status === 'failed_delivery')) {
    out.push({ key: 'assign', label: riderId ? 'Reassign rider' : 'Assign rider' });
  }
  if (delivery && (status === 'ready' || status === 'failed_delivery')) {
    out.push({ key: 'out_for_delivery', label: 'Out for delivery', disabled: !riderId });
  }
  if (!delivery && status === 'ready') out.push({ key: 'collected', label: 'Mark collected' });
  if (status === 'out_for_delivery') out.push({ key: 'delivered', label: 'Mark delivered' }, { key: 'failed', label: 'Mark failed' });
  if (canTransition(status, 'cancelled')) out.push({ key: 'cancel', label: 'Cancel', danger: true });
  return out;
}
