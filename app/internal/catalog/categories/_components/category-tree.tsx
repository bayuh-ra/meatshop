'use client';

import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Plus } from 'lucide-react';
import type { CategoryRow } from '@/types/category';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { NO_COLOR } from './category-colors';

type Props = {
  categories: CategoryRow[];
  selectedId: string | null;
  perms: { create: boolean; update: boolean };
  isBusy: boolean;
  onSelect: (c: CategoryRow) => void;
  onAddSub: (c: CategoryRow) => void;
  onMove: (c: CategoryRow, direction: 'up' | 'down') => void;
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Sorts categories by sort order and groups subcategories under their parent. */
export function useCategoryGroups(categories: CategoryRow[]) {
  return useMemo(() => {
    const bySort = [...categories].sort((a, b) => a.sortOrder - b.sortOrder);
    const childrenOf = new Map<string, CategoryRow[]>();
    for (const c of bySort) if (c.parentId) childrenOf.set(c.parentId, [...(childrenOf.get(c.parentId) ?? []), c]);
    return { tops: bySort.filter((c) => !c.parentId), childrenOf };
  }, [categories]);
}

function HiddenBadge() {
  return (
    <Badge variant="outline" className="text-muted-foreground">
      Hidden
    </Badge>
  );
}

/** Category tree card: top-level categories with their subcategories under them, in sort order. */
export function CategoryTree({ categories, selectedId, perms, isBusy, onSelect, onAddSub, onMove }: Props) {
  const { tops, childrenOf } = useCategoryGroups(categories);
  // Track what is collapsed, so categories added later start expanded (their new subcategories stay visible).
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const toggle = (id: string) =>
    setCollapsed((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const rowTone = (isSelected: boolean) => (isSelected ? 'border-l-primary bg-primary/5' : 'border-l-transparent hover:bg-muted/50');

  return (
    <section className="min-w-0 overflow-hidden rounded-xl border border-border bg-card shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3 px-4 pt-4 pb-3 sm:px-5 sm:pt-5">
        <div className="min-w-0">
          <h2 className="font-display! text-2xl leading-tight text-brand-ink">Category tree</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {plural(tops.length, 'category', 'categories')} · {plural(categories.length - tops.length, 'subcategory', 'subcategories')}
          </p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setCollapsed(new Set())}>
            Expand all
          </Button>
          <Button size="sm" variant="outline" onClick={() => setCollapsed(new Set(tops.map((t) => t.id)))}>
            Collapse all
          </Button>
        </div>
      </div>

      {tops.length === 0 ? (
        <p className="border-t border-border p-8 text-center text-sm text-muted-foreground">No categories yet. Add your first category.</p>
      ) : (
        <ul>
          {tops.map((c, i) => {
            const kids = childrenOf.get(c.id) ?? [];
            const isOpen = !collapsed.has(c.id);
            const meta = [c.code, plural(kids.length, 'subcategory', 'subcategories'), c.coldChainRequired && 'cold chain'].filter(Boolean).join(' · ');
            return (
              <li key={c.id} className="border-t border-border">
                <div className={cn('flex items-center gap-1 border-l-[3px] pr-3 sm:gap-2 sm:pr-5', rowTone(selectedId === c.id))}>
                  <button
                    type="button"
                    onClick={() => toggle(c.id)}
                    aria-expanded={isOpen}
                    aria-label={`${isOpen ? 'Collapse' : 'Expand'} ${c.name}`}
                    className="flex h-14 w-11 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground"
                  >
                    {isOpen ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelect(c)}
                    aria-current={selectedId === c.id || undefined}
                    className="flex min-w-0 flex-1 items-center gap-3 py-3 text-left"
                  >
                    <span className="size-3.5 shrink-0 rounded-sm" style={{ backgroundColor: c.color ?? NO_COLOR }} aria-hidden />
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold break-words text-foreground">{c.name}</span>
                        {!c.showInApp && <HiddenBadge />}
                      </span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">{meta}</span>
                    </span>
                  </button>
                  {perms.update && (
                    <div className="flex shrink-0 gap-1">
                      <Button size="icon" variant="outline" aria-label={`Move ${c.name} up`} disabled={isBusy || i === 0} onClick={() => onMove(c, 'up')}>
                        <ArrowUp />
                      </Button>
                      <Button size="icon" variant="outline" aria-label={`Move ${c.name} down`} disabled={isBusy || i === tops.length - 1} onClick={() => onMove(c, 'down')}>
                        <ArrowDown />
                      </Button>
                    </div>
                  )}
                </div>

                {isOpen && (
                  <ul>
                    {kids.map((k, j) => (
                      <li key={k.id} className="border-t border-border/60">
                        <div className={cn('flex items-center gap-2 border-l-[3px] pr-3 sm:pr-5', rowTone(selectedId === k.id))}>
                          <button
                            type="button"
                            onClick={() => onSelect(k)}
                            aria-current={selectedId === k.id || undefined}
                            className="flex min-h-12 min-w-0 flex-1 items-center gap-3 py-2 pl-12 text-left sm:pl-14"
                          >
                            <span className="h-px w-3 shrink-0 bg-border" aria-hidden />
                            <span className={cn('min-w-0 flex-1 break-words', k.showInApp ? 'text-foreground' : 'text-muted-foreground')}>{k.name}</span>
                            {!k.showInApp && <HiddenBadge />}
                            <span className="font-mono text-xs text-muted-foreground">{k.code}</span>
                          </button>
                          {perms.update && (
                            <div className="flex shrink-0 gap-1">
                              <Button size="icon" variant="ghost" aria-label={`Move ${k.name} up`} disabled={isBusy || j === 0} onClick={() => onMove(k, 'up')}>
                                <ArrowUp />
                              </Button>
                              <Button size="icon" variant="ghost" aria-label={`Move ${k.name} down`} disabled={isBusy || j === kids.length - 1} onClick={() => onMove(k, 'down')}>
                                <ArrowDown />
                              </Button>
                            </div>
                          )}
                        </div>
                      </li>
                    ))}
                    {perms.create && (
                      <li className="border-t border-border/60">
                        <button
                          type="button"
                          onClick={() => onAddSub(c)}
                          className="flex min-h-11 w-full items-center gap-2 pr-4 pl-12 text-left text-sm font-semibold text-primary hover:bg-muted/50 sm:pl-14"
                        >
                          <Plus className="size-4" /> Add subcategory
                        </button>
                      </li>
                    )}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
