'use client';

// Step 2a: how each iBS class (MANOK, PORK, FROZEN…) maps onto a website category, or "Don't import".

import { useState } from 'react';
import { toast } from 'sonner';
import type { CategoryRow } from '@/types/category';
import { STORAGE_TYPES, type ClassMap, type ImportPreview, type StorageType } from '@/types/product';
import { titleCase } from '@/lib/ibs/plan-import';
import { useSaveClassMaps } from '@/hooks/use-products';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import { CARD, FIELD, apiMessage } from '@/app/internal/catalog/_components/form-styles';

const STORAGE_LABEL: Record<StorageType, string> = { fresh: 'Fresh / chilled', frozen: 'Frozen', shelf: 'Shelf-stable' };

type Props = { classes: ImportPreview['classes']; categories: CategoryRow[]; canCreateCategories: boolean; onSaved: () => void };

/** Select value for "+ New category". */
const NEW = '__new__';

export function ClassMapTable({ classes, categories, canCreateCategories, onSaved }: Props) {
  const save = useSaveClassMaps();
  const [draft, setDraft] = useState<Record<string, ClassMap>>(() =>
    Object.fromEntries(classes.map((c) => [c.posClass, c.map ?? { posClass: c.posClass, categoryId: null, storage: null, skip: false }])),
  );
  const set = (posClass: string, patch: Partial<ClassMap>) => setDraft((d) => ({ ...d, [posClass]: { ...d[posClass], ...patch } }));
  const options = [...categories].sort((a, b) => (a.parentName ?? a.name).localeCompare(b.parentName ?? b.name) || a.sortOrder - b.sortOrder);
  const isNew = (m: ClassMap) => !m.categoryId && m.newCategoryName !== undefined;
  const incomplete = Object.values(draft)
    .filter((m) => !m.skip && (!m.storage || (isNew(m) ? !m.newCategoryName?.trim() : !m.categoryId)))
    .map((m) => m.posClass);

  // Every row with no category (and not "Don't import") gets its own new category named after the class.
  const fillAll = () =>
    setDraft((d) =>
      Object.fromEntries(
        Object.entries(d).map(([k, m]) =>
          m.skip || m.categoryId || isNew(m) ? [k, m] : [k, { ...m, newCategoryName: titleCase(m.posClass), storage: m.storage ?? 'fresh' }],
        ),
      ),
    );

  const onSave = () =>
    save.mutate(Object.values(draft), {
      onSuccess: ({ created }) => {
        toast.success(created ? `Mapping saved · ${created} ${created === 1 ? 'category' : 'categories'} created` : 'Mapping saved');
        onSaved();
      },
      onError: (err) => toast.error(apiMessage(err)),
    });

  return (
    <section className={CARD} aria-labelledby="classes-title">
      <h2 id="classes-title" className="text-lg font-semibold text-foreground">iBS classes</h2>
      <p className="mt-1 text-sm text-muted-foreground">Pick where each iBS class goes on the website. New products get this category and storage; you can change them per product later.</p>
      {canCreateCategories && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" onClick={fillAll}>
            New category for each unmapped class
          </Button>
          <span className="text-xs text-muted-foreground">New categories are hidden from shoppers until you turn them on in Categories. Give rows the same name to share one category.</span>
        </div>
      )}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
              <th className="py-2 pr-3 font-semibold">iBS class</th>
              <th className="py-2 pr-3 font-semibold">Items</th>
              <th className="py-2 pr-3 font-semibold">Category</th>
              <th className="py-2 pr-3 font-semibold">Storage</th>
              <th className="py-2 font-semibold">Don&apos;t import</th>
            </tr>
          </thead>
          <tbody>
            {classes.map(({ posClass, itemCount }) => {
              const m = draft[posClass];
              const missing = incomplete.includes(posClass);
              return (
                <tr key={posClass} className="border-t border-border">
                  <td className="py-2 pr-3 font-medium text-foreground">{posClass || '(no class)'}</td>
                  <td className="py-2 pr-3 text-muted-foreground">{itemCount}</td>
                  <td className="py-2 pr-3">
                    <select
                      aria-label={`Category for ${posClass}`}
                      className={cn(FIELD, 'h-10')}
                      disabled={m.skip}
                      aria-invalid={missing && !m.categoryId && !isNew(m)}
                      value={isNew(m) ? NEW : (m.categoryId ?? '')}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (v === NEW) set(posClass, { categoryId: null, newCategoryName: titleCase(posClass) });
                        else set(posClass, { categoryId: v || null, newCategoryName: undefined });
                      }}
                    >
                      <option value="">Pick a category</option>
                      {canCreateCategories && <option value={NEW}>+ New category</option>}
                      {options.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.parentName ? `${c.parentName} › ${c.name}` : c.name}
                        </option>
                      ))}
                    </select>
                    {isNew(m) && !m.skip && (
                      <input
                        aria-label={`New category name for ${posClass}`}
                        className={cn(FIELD, 'mt-1.5 h-10')}
                        maxLength={60}
                        placeholder="Category name"
                        aria-invalid={missing && !m.newCategoryName?.trim()}
                        value={m.newCategoryName ?? ''}
                        onChange={(e) => set(posClass, { newCategoryName: e.target.value })}
                      />
                    )}
                  </td>
                  <td className="py-2 pr-3">
                    <select
                      aria-label={`Storage for ${posClass}`}
                      className={cn(FIELD, 'h-10')}
                      disabled={m.skip}
                      aria-invalid={missing && !m.storage}
                      value={m.storage ?? ''}
                      onChange={(e) => set(posClass, { storage: (e.target.value || null) as StorageType | null })}
                    >
                      <option value="">Pick storage</option>
                      {STORAGE_TYPES.map((s) => (
                        <option key={s} value={s}>{STORAGE_LABEL[s]}</option>
                      ))}
                    </select>
                  </td>
                  <td className="py-2">
                    <Checkbox aria-label={`Don't import ${posClass}`} checked={m.skip} onCheckedChange={(v) => set(posClass, { skip: v === true })} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {incomplete.length ? `Still to map: ${incomplete.join(', ')}` : 'Every class is mapped.'}
        </p>
        <Button onClick={onSave} disabled={save.isPending || incomplete.length > 0}>
          {save.isPending ? 'Saving…' : 'Save mapping'}
        </Button>
      </div>
    </section>
  );
}
