import type { OrderStatus } from '@/prisma/generated/enums';

/** One branch day (or all visible branches), as the API answers it. All money is centavos. */
export type DaySummary = {
  /** Orders placed on the day, whatever their status. */
  ordersToday: number;
  /** Orders handed over (delivered or collected) on the day, whenever placed, net of their refunds. */
  salesToday: number;
  /** COD cash riders hold right now, from any day. Not limited to the requested date. */
  codHeld: number;
  /** COD cash received from riders on the day. */
  codRemitted: number;
  /** Cash due on pay-at-counter pickups collected on the day, before any refunds. */
  counterCash: number;
  /** Refunds recorded on the day, for orders of any date. */
  refunds: number;
  /** The orders placed on the day, by their current status. */
  countsByStatus: Partial<Record<OrderStatus, number>>;
};
