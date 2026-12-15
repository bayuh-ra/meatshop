'use client';

// One category on the import screen: its name and number of items; click to open its products.

import { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { checkRow, type DraftRow } from '@/lib/ibs/plan-import';
import { cn } from '@/lib/utils';
import { ImportRowEditor, ROW_GRID, type CategoryOptions } from './import-row';

type Props = {
  title: string;
  hint?: string;
  rows: DraftRow[];
  options: CategoryOptions;
  startOpen?: boolean;
  disabled: boolean;
  onChange: (code: string, patch: Partial<DraftRow>) => void;
};

export function CategoryGroup({ title, hint, rows, options, startOpen = false, disabled, onChange }: Props) {
  const [open, setOpen] = useState(startOpen);
  const bodyId = useId();
  const unticked = rows.filter((r) => !r.include).length;
  const toFix = rows.filter((r) => r.include && checkRow(r, r.inactiveInIbs).problems.length > 0).length;

  return (
    <section className="min-w-0 overflow-hidden rounded-xl border border-border bg-card shadow-sm">
      <h3>
        <button type="button" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/50">
          <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform', !open && '-rotate-90')} />
          <span className="min-w-0 flex-1 truncate font-semibold text-foreground">{title}</span>
          {toFix > 0 && <span className="text-sm text-destructive">{toFix} to fix</span>}
          {unticked > 0 && <span className="text-sm text-muted-foreground">{unticked} not ticked</span>}
          <span className="text-sm text-muted-foreground">
            {rows.length.toLocaleString()} {rows.length === 1 ? 'item' : 'items'}
          </span>
        </button>
      </h3>
      <div id={bodyId} hidden={!open}>
        {open && (
          <>
            {hint && <p className="px-4 pb-3 text-sm text-muted-foreground">{hint}</p>}
            <div aria-hidden className={cn('hidden px-4 pb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase', ROW_GRID)}>
              <span />
              <span>Product name</span>
              <span>Price (₱)</span>
              <span>UOM</span>
              <span>Category</span>
              <span>Storage</span>
            </div>
            <ul>
              {rows.map((r) => (
                <ImportRowEditor key={r.code} row={r} options={options} disabled={disabled} onChange={onChange} />
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
