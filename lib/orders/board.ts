// The staff order board: which column an order belongs to, and what a card button does.
import type { OrderStatus } from '../../prisma/generated/enums';
import { manilaDayRange } from '../manila-date';
import type { OrderActionKey } from './actions';

export type BoardColumnKey = 'awaiting' | 'preparing' | 'ready' | 'out' | 'done';

export const BOARD_COLUMNS: { key: BoardColumnKey; title: string; statuses: OrderStatus[]; dot: string }[] = [
  { key: 'awaiting', title: 'Awaiting confirmation', statuses: ['placed'], dot: '#d6202a' },
  { key: 'preparing', title: 'Preparing', statuses: ['confirmed'], dot: '#8b2f6e' },
  { key: 'ready', title: 'Ready', statuses: ['ready'], dot: '#1f6f6a' },
  { key: 'out', title: 'Out for delivery', statuses: ['out_for_delivery', 'failed_delivery'], dot: '#2c4f9e' },
  { key: 'done', title: 'Completed today', statuses: ['delivered', 'collected', 'cancelled'], dot: '#2e6b3a' },
];

// The dates are typed Date on the server row but arrive as ISO strings; `new Date` takes both.
type BoardRow = { status: OrderStatus; placedAt: Date | string; completedAt: Date | string | null; cancelledAt: Date | string | null };

const time = (at: Date | string) => new Date(at).getTime();
const finishedAt = (o: BoardRow) => time(o.completedAt ?? o.cancelledAt ?? o.placedAt);

/** True when the instant falls on the same Manila calendar day as `now`. */
export function isSameManilaDay(at: Date | string, now: Date): boolean {
  const day = new Date(now.getTime() + 8 * 3_600_000).toISOString().slice(0, 10);
  const { gte, lt } = manilaDayRange(day, day);
  return time(at) >= gte.getTime() && time(at) < lt.getTime();
}

/** The five columns. Open orders are oldest first; the done column is today's only, latest first. */
export function boardColumns<T extends BoardRow>(orders: T[], now: Date) {
  return BOARD_COLUMNS.map((col) => {
    const inColumn = orders.filter((o) => col.statuses.includes(o.status));
    return {
      ...col,
      orders: col.key === 'done'
        ? inColumn.filter((o) => isSameManilaDay(new Date(finishedAt(o)), now)).sort((a, b) => finishedAt(b) - finishedAt(a))
        : inColumn.sort((a, b) => time(a.placedAt) - time(b.placedAt)),
    };
  });
}

/**
 * Assigning needs a rider, failing or cancelling a reason and collecting the customer's PIN; every other button
 * moves the order at once.
 */
export function runBoardAction<T>(order: T, key: OrderActionKey, handlers: {
  transition: (order: T, to: Exclude<OrderActionKey, 'assign' | 'collected'>) => void;
  openAssign: (order: T) => void;
  openReason: (order: T, to: 'failed' | 'cancel') => void;
  openCollect: (order: T) => void;
}): void {
  if (key === 'assign') handlers.openAssign(order);
  else if (key === 'collected') handlers.openCollect(order);
  else if (key === 'failed' || key === 'cancel') handlers.openReason(order, key);
  else handlers.transition(order, key);
}
