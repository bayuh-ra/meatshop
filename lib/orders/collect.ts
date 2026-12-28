// When the order page offers the pickup hand-over. The server enforces the same rules (services/orders.ts).
import type { Fulfillment, OrderStatus } from '../../prisma/generated/enums';

export const showCollectPanel = (permissions: string[], order: { status: OrderStatus; fulfillment: Fulfillment }): boolean =>
  permissions.includes('orders:update') && order.fulfillment === 'pickup' && order.status === 'ready';
