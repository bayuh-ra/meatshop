'use client';

import { cn } from '@/lib/utils';

type Option<K extends string> = { key: K; label: string; count?: number };
type Props<K extends string> = { label: string; options: Option<K>[]; value: K; onChange: (key: K) => void };

/** A row of rounded buttons; one is picked. */
export function FilterChips<K extends string>({ label, options, value, onChange }: Props<K>) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          aria-pressed={o.key === value}
          onClick={() => onChange(o.key)}
          className={cn(
            'h-10 rounded-full border px-4 text-sm font-semibold whitespace-nowrap',
            o.key === value ? 'border-brand-ink bg-brand-ink text-white' : 'border-border bg-card text-foreground hover:bg-muted',
          )}
        >
          {o.label}
          {o.count !== undefined && <span className="ml-1.5 font-normal opacity-75">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}
