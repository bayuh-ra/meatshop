'use client';

import { Clock, Slice } from 'lucide-react';
import type { CategoryRow } from '@/types/category';
import type { CutRow } from '@/types/cut';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { formatFee } from './cut-format';

/** 'all' or a top-level category id. */
export type CutFilter = string;

type Props = {
  cuts: CutRow[];
  /** Top-level categories in sort order (for the filter pills). */
  tops: CategoryRow[];
  filter: CutFilter;
  onFilter: (f: CutFilter) => void;
  selectedId: string | null;
  onSelect: (c: CutRow) => void;
};

const offeredOn = (c: CutRow, categoryId: string) => c.categories.some((k) => k.id === categoryId);

function FilterPill({ active, label, count, onClick }: { active: boolean; label: string; count: number; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold whitespace-nowrap transition-colors',
        active ? 'border-brand-ink bg-brand-ink text-background' : 'border-border bg-background text-foreground hover:bg-muted',
      )}
    >
      {label}
      <span className={cn('font-medium tabular-nums', active ? 'opacity-70' : 'text-muted-foreground')}>{count}</span>
    </button>
  );
}

/** Cut options card: category filter pills and one row per cut. */
export function CutList({ cuts, tops, filter, onFilter, selectedId, onSelect }: Props) {
  // Only categories that have at least one cut get a pill (hidden ones too).
  const pills = tops.map((t) => ({ t, count: cuts.filter((c) => offeredOn(c, t.id)).length })).filter((p) => p.count > 0);
  const shown = filter === 'all' ? cuts : cuts.filter((c) => offeredOn(c, filter));

  return (
    <section className="min-w-0 overflow-hidden rounded-xl border border-border bg-card shadow-sm">
      <div className="px-4 pt-4 pb-3 sm:px-5 sm:pt-5">
        <h2 className="font-display! text-2xl leading-tight text-brand-ink">Cut &amp; prep options</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">Shoppers pick one on the product page. The longest extra prep time in an order is added to its prep target.</p>
        {cuts.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filter by category">
            <FilterPill active={filter === 'all'} label="All" count={cuts.length} onClick={() => onFilter('all')} />
            {pills.map(({ t, count }) => (
              <FilterPill key={t.id} active={filter === t.id} label={t.name} count={count} onClick={() => onFilter(t.id)} />
            ))}
          </div>
        )}
      </div>

      {shown.length === 0 ? (
        <p className="border-t border-border p-8 text-center text-sm text-muted-foreground">
          {cuts.length === 0 ? 'No cut options yet. Add Cubed, Sliced thin, For adobo…' : 'No cut options offered on this category.'}
        </p>
      ) : (
        <ul>
          {shown.map((c) => {
            const isSelected = c.id === selectedId;
            return (
              <li key={c.id} className="border-t border-border">
                <button
                  type="button"
                  onClick={() => onSelect(c)}
                  aria-current={isSelected || undefined}
                  className={cn(
                    'flex w-full items-center gap-3 border-l-[3px] px-4 py-3 text-left transition-colors sm:px-5',
                    isSelected ? 'border-l-primary bg-primary/5' : 'border-l-transparent hover:bg-muted/50',
                  )}
                >
                  <span
                    className={cn(
                      'flex size-10 shrink-0 items-center justify-center rounded-full',
                      c.isActive ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground',
                    )}
                    aria-hidden
                  >
                    <Slice className="size-[18px]" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className={cn('font-semibold break-words', c.isActive ? 'text-foreground' : 'text-muted-foreground')}>{c.name}</span>
                      {!c.isActive && (
                        <Badge variant="outline" className="text-muted-foreground">
                          Off
                        </Badge>
                      )}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      {c.categories.length > 0 ? c.categories.map((k) => k.name).join(', ') : 'Not offered anywhere'}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-1.5">
                    <Badge variant={c.feeType === 'free' ? 'secondary' : 'outline'} className="tabular-nums">
                      {formatFee(c.feeType, c.feeCents)}
                    </Badge>
                    {c.prepMins > 0 && (
                      <Badge variant="outline" className="gap-1 text-muted-foreground">
                        <Clock className="size-3" aria-hidden />+{c.prepMins} min
                      </Badge>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
