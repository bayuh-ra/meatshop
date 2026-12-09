import type { ManagedAccountRow } from '@/services/platform/client-admins';
import type { AccountItem } from './accounts-list';

/** Dates become ISO strings so the rows can go to the client list. */
export function toAccountItems(rows: ManagedAccountRow[]): AccountItem[] {
  return rows.map((r) => ({ ...r, lastLoginAt: r.lastLoginAt?.toISOString() ?? null }));
}
