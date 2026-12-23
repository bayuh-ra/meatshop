// Until which status a customer may cancel their own order, per the shop's `cancelWindowStatus` setting.
import type { OrderStatus } from '../../prisma/generated/enums';

const PLACED: OrderStatus[] = ['placed', 'awaiting_confirmation'];
const CONFIRMED: OrderStatus[] = [...PLACED, 'confirmed'];
const CANCEL_UNTIL: Record<string, OrderStatus[]> = {
  Placed: PLACED,
  Confirmed: CONFIRMED,
  Preparing: [...CONFIRMED, 'preparing'],
};

export function customerCanCancel(window: string, status: OrderStatus): boolean {
  return (CANCEL_UNTIL[window] ?? CONFIRMED).includes(status);
}

/** True while something can still happen to the order. A failed delivery can be sent out again. */
export function isOpenOrder(status: OrderStatus): boolean {
  return status !== 'delivered' && status !== 'collected' && status !== 'cancelled';
}
