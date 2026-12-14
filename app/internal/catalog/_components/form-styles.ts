import { ApiError, errorMessage } from '@/lib/api-client';

/** The catalog editors' roomy field look, in theme colours (same as Cuts and Categories). */
export const FIELD =
  'w-full rounded-xl border border-border bg-card px-3 text-[15px] text-foreground placeholder:text-muted-foreground outline-none focus:border-primary/50 focus:ring-4 focus:ring-primary/10 disabled:bg-muted aria-invalid:border-destructive';
export const LABEL = 'text-sm font-semibold text-foreground';
export const CARD = 'min-w-0 rounded-xl border border-border bg-card p-4 shadow-sm sm:p-5';

/** The server's own message for validation, upload and conflict errors; the generic text otherwise. */
export function apiMessage(err: unknown): string {
  if (err instanceof ApiError && err.status >= 400 && err.status < 500 && err.message && err.message !== err.code) return err.message;
  return errorMessage(err);
}

export const peso = (cents: number) =>
  `₱${(cents / 100).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
