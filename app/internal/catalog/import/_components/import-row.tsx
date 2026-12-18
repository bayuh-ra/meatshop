'use client';

// One product on the import screen: everything staff may change before importing, and what is wrong with it.

import { MAX_NAME, SHOP_CATEGORIES, checkRow, type DraftRow, type ImportUnit, type ShopCategory } from '@/lib/ibs/plan-import';
import { STORAGE_TYPES, type StorageType } from '@/types/product';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import { FIELD } from '@/app/internal/catalog/_components/form-styles';

const STORAGE_LABEL: Record<StorageType, string> = { fresh: 'Fresh', frozen: 'Frozen', shelf: 'Shelf' };
const NEW = 'new:';

export type CategoryOptions = {
  existing: { id: string; label: string }[];
  /** Shop categories that don't exist yet; the import creates them. */
  toCreate: ShopCategory[];
};

/** Column widths shared by the rows and the heading above them. */
export const ROW_GRID =
  'lg:grid lg:grid-cols-[24px_minmax(0,2.2fr)_120px_84px_minmax(0,1.4fr)_112px] lg:items-start lg:gap-3';

type Props = { row: DraftRow; options: CategoryOptions; disabled: boolean; onChange: (code: string, patch: Partial<DraftRow>) => void };

export function ImportRowEditor({ row: r, options, disabled, onChange }: Props) {
  const set = (patch: Partial<DraftRow>) => onChange(r.code, patch);
  const { problems, notices, active } = checkRow(r, r.inactiveInIbs);
  const off = disabled || !r.include;
  const has = (p: string) => r.include && problems.some((x) => x.toLowerCase().includes(p));
  const input = cn(FIELD, 'h-10');
  const caption = 'mb-1 block text-xs text-muted-foreground lg:sr-only';

  return (
    <li className={cn('border-t border-border px-4 py-3', !r.include && 'opacity-60')} aria-label={r.posName}>
      <div className={cn('grid grid-cols-2 gap-3', ROW_GRID)}>
        <div className="col-span-2 flex items-center gap-2 lg:col-span-1 lg:h-10">
          <Checkbox aria-label={`Import ${r.posName}`} checked={r.include} disabled={disabled} onCheckedChange={(v) => set({ include: v === true })} />
          <span className="text-sm text-foreground lg:hidden">Import</span>
        </div>
        <label className="col-span-2 min-w-0 lg:col-span-1">
          <span className={caption}>Product name</span>
          <input className={input} value={r.name} maxLength={MAX_NAME} disabled={off} aria-invalid={has('name')} onChange={(e) => set({ name: e.target.value })} />
          <span className="mt-1 block truncate text-xs text-muted-foreground">
            {r.code} · receipt: {r.posName}
          </span>
        </label>
        <label className="min-w-0">
          <span className={caption}>Price (₱)</span>
          <input className={input} inputMode="decimal" value={r.price} disabled={off} aria-invalid={has('price') || has('decimals') || has('₱1,000,000')} onChange={(e) => set({ price: e.target.value })} />
        </label>
        <label className="min-w-0">
          <span className={caption}>UOM</span>
          <select className={input} value={r.unit ?? ''} disabled={off} aria-invalid={has('uom')} onChange={(e) => set({ unit: (e.target.value || null) as ImportUnit | null })}>
            {!r.unit && <option value="">Pick</option>}
            <option value="kg">kg</option>
            <option value="piece">pc</option>
          </select>
        </label>
        <label className="min-w-0">
          <span className={caption}>Category</span>
          <select
            className={input}
            value={r.categoryId ?? (r.newCategoryName ? NEW + r.newCategoryName : '')}
            disabled={off}
            aria-invalid={has('category')}
            onChange={(e) => {
              const v = e.target.value;
              set(v.startsWith(NEW) ? { categoryId: null, newCategoryName: v.slice(NEW.length) as ShopCategory } : { categoryId: v || null, newCategoryName: null });
            }}
          >
            {(!active || (!r.categoryId && !r.newCategoryName)) && <option value="">{active ? 'Pick a category' : 'No category'}</option>}
            {SHOP_CATEGORIES.filter((c) => options.toCreate.includes(c)).map((c) => (
              <option key={c} value={NEW + c}>{c}</option>
            ))}
            {options.existing.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>
        </label>
        <label className="min-w-0">
          <span className={caption}>Storage</span>
          <select className={input} value={r.storage} disabled={off} onChange={(e) => set({ storage: e.target.value as StorageType })}>
            {STORAGE_TYPES.map((s) => (
              <option key={s} value={s}>{STORAGE_LABEL[s]}</option>
            ))}
          </select>
        </label>
      </div>
      {r.include && problems.length > 0 && <p role="alert" className="mt-2 text-sm text-destructive lg:pl-9">{problems.join(' · ')}</p>}
      {r.include && notices.length > 0 && <p className="mt-2 text-sm text-muted-foreground lg:pl-9">{notices.join(' · ')}</p>}
      {r.include && r.flagged && !problems.length && !notices.length && <p className="mt-2 text-sm text-muted-foreground lg:pl-9">✓ Fixed</p>}
    </li>
  );
}
