'use client';

import { cn } from '@/lib/utils';
import type { Group } from './product-filter';

type Props = { groups: (Group & { count: number })[]; total: number; value: string; onChange: (categoryId: string) => void };

/** Categories with their counts: a side panel on wide screens, a row of buttons that scrolls sideways on smaller ones. */
export function CategoryRail({ groups, total, value, onChange }: Props) {
  const items = [{ id: 'all', name: 'All products', count: total }, ...groups];
  return (
    <nav aria-label="Categories" className="min-w-0 lg:sticky lg:top-20 lg:rounded-xl lg:border lg:border-border lg:bg-card lg:p-3 lg:shadow-sm">
      <p className="font-display! hidden px-2 pt-1 pb-2 text-xs font-semibold tracking-[0.14em] text-muted-foreground uppercase lg:block">Categories</p>
      <ul className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] lg:block lg:overflow-visible lg:pb-0">
        {items.map((c) => {
          const on = value === c.id;
          return (
            <li key={c.id} className="shrink-0">
              <button
                type="button"
                aria-pressed={on}
                onClick={() => onChange(c.id)}
                className={cn(
                  'inline-flex h-10 w-full items-center gap-2.5 rounded-full border px-3.5 text-left text-sm whitespace-nowrap lg:rounded-lg lg:border-transparent lg:px-2',
                  on ? 'border-primary bg-primary/5 font-semibold text-primary' : 'border-border bg-card text-foreground hover:bg-muted',
                )}
              >
                <span className="min-w-0 truncate lg:flex-1">{c.name}</span>
                <span className="text-xs font-normal text-muted-foreground">{c.count}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
