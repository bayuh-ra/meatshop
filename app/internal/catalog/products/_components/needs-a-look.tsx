'use client';

import { cn } from '@/lib/utils';
import { LOOKS, hasLook, type ListRow, type Look } from './product-filter';

export const LOOK_TITLE: Record<Look, string> = { out: 'Out of stock', low: 'Low stock', hidden: 'Hidden from app', override: 'Price overrides', nophoto: 'Missing photo' };
const COLOR: Record<Look, string> = { out: 'text-primary', low: 'text-amber-600', hidden: 'text-brand-ink', override: 'text-orange-800', nophoto: 'text-fuchsia-900' };

type Props = { rows: ListRow[]; branchName: string; value: Look | null; onChange: (look: Look | null) => void };

/** Five counts of products that may need work; pressing one filters the list to them, pressing it again shows all. */
export function NeedsALook({ rows, branchName, value, onChange }: Props) {
  const hint: Record<Look, string> = {
    out: 'No stock recorded',
    low: 'At or below restock level',
    hidden: `Switched off for ${branchName}`,
    override: `${branchName} price ≠ base price`,
    nophoto: 'Shows a blank tile in the app',
  };
  return (
    <section aria-labelledby="look-title" className="mb-5">
      <div className="mb-2.5 flex items-baseline justify-between gap-3">
        <h2 id="look-title" className="font-display! text-2xl leading-tight text-brand-ink">Needs a look</h2>
        <p className="text-xs text-muted-foreground">Tap to filter the list</p>
      </div>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 xl:grid-cols-5">
        {LOOKS.map((k) => {
          const on = value === k;
          return (
            <button
              key={k}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? null : k)}
              className={cn(
                'flex min-w-0 items-center gap-3 rounded-xl border px-3 py-3 text-left shadow-sm transition-colors sm:px-4',
                on ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-border bg-card hover:border-stone-400',
              )}
            >
              <span className={cn('font-display! shrink-0 text-3xl leading-none font-semibold tabular-nums', COLOR[k])}>{rows.filter((r) => hasLook(r, k)).length}</span>
              <span className="min-w-0">
                <span className="block text-sm leading-tight font-semibold text-foreground">{LOOK_TITLE[k]}</span>
                <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{hint[k]}</span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
