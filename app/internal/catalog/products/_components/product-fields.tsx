'use client';

// Fields shared by Add product and the Details tab: category, tax, prices with margin, weights and the per-branch rows.

import { useState } from 'react';
import { toast } from 'sonner';
import type { CategoryRow } from '@/types/category';
import type { ProductUnit } from '@/types/product';
import { useSaveWeightChoices, useWeightChoices } from '@/hooks/use-weight-choices';
import { parsePrice } from '@/lib/ibs/plan-import';
import { marginPercent } from '@/lib/margin';
import { TAX_CODES, TAX_LABEL } from '@/lib/tax-codes';
import { UNIT_LABEL } from '@/schema/shop';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { FIELD, LABEL, apiMessage, peso } from '@/app/internal/catalog/_components/form-styles';

const INPUT = cn(FIELD, 'mt-1.5 h-11');
const HINT = 'mt-1.5 text-xs text-muted-foreground';

export function FieldError({ messages }: { messages?: string[] }) {
  if (!messages?.length) return null;
  return (
    <p role="alert" className="mt-1.5 text-xs text-destructive">
      {messages[0]}
    </p>
  );
}

/** Pesos as typed → centavos, or null when blank or wrong. */
export const centsOf = (text: string): number | null => {
  const p = parsePrice(text);
  return 'cents' in p ? p.cents : null;
};
export const priceInput = (cents: number | null) => (cents === null ? '' : (cents / 100).toFixed(2));

type CategoryFieldsProps = { id: string; categories: CategoryRow[]; value: string; onChange: (id: string) => void; errors?: string[] };

/** Category, then its sub-categories. `value` is the sub-category when one is picked, else the category. */
export function CategoryFields({ id, categories, value, onChange, errors }: CategoryFieldsProps) {
  const bySort = (a: CategoryRow, b: CategoryRow) => a.sortOrder - b.sortOrder;
  const picked = categories.find((c) => c.id === value);
  const topId = picked ? (picked.parentId ?? picked.id) : '';
  const subs = categories.filter((c) => topId && c.parentId === topId).sort(bySort);
  return (
    <>
      <div>
        <label htmlFor={`${id}-cat`} className={LABEL}>Category</label>
        <select id={`${id}-cat`} className={INPUT} value={topId} aria-invalid={!!errors} onChange={(e) => onChange(e.target.value)}>
          {!topId && <option value="">Pick a category</option>}
          {categories.filter((c) => !c.parentId).sort(bySort).map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <FieldError messages={errors} />
      </div>
      <div>
        <label htmlFor={`${id}-sub`} className={LABEL}>Sub-category</label>
        <select id={`${id}-sub`} className={INPUT} disabled={!subs.length} value={picked?.parentId ? picked.id : ''} onChange={(e) => onChange(e.target.value || topId)}>
          <option value="">{subs.length ? 'None' : topId ? 'None added yet' : 'Category first'}</option>
          {subs.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </div>
    </>
  );
}

export function TaxField({ id, value, onChange, errors }: { id: string; value: string; onChange: (code: string) => void; errors?: string[] }) {
  const known = (TAX_CODES as readonly string[]).includes(value);
  return (
    <div>
      <label htmlFor={`${id}-tax`} className={LABEL}>Tax</label>
      <select id={`${id}-tax`} className={INPUT} value={value} aria-invalid={!!errors} onChange={(e) => onChange(e.target.value)}>
        {/* A blank or other code from an iBS import stays until staff pick one. */}
        {!known && <option value={value}>{value || 'Pick a tax code'}</option>}
        {TAX_CODES.map((c) => (
          <option key={c} value={c}>{c} · {TAX_LABEL[c]}</option>
        ))}
      </select>
      <FieldError messages={errors} />
    </div>
  );
}

type PriceFieldsProps = {
  id: string;
  unit: ProductUnit;
  price: string;
  cost: string;
  /** Cost of the latest delivery; it replaces the typed cost in the margin. */
  deliveryCostCents?: number | null;
  onChange: (patch: { price?: string; costPrice?: string }) => void;
  errors: Record<string, string[]>;
  priceKey: 'price' | 'basePrice';
};

/** Base price and cost price, with the margin below. */
export function PriceFields({ id, unit, price, cost, deliveryCostCents = null, onChange, errors, priceKey }: PriceFieldsProps) {
  const per = UNIT_LABEL[unit];
  const margin = marginPercent(centsOf(price), deliveryCostCents ?? centsOf(cost));
  return (
    <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2">
      <div>
        <label htmlFor={`${id}-price`} className={LABEL}>Base price (₱/{per})</label>
        <input id={`${id}-price`} inputMode="decimal" className={INPUT} placeholder="e.g. 380.00" maxLength={12} value={price} aria-invalid={!!errors[priceKey]} onChange={(e) => onChange({ price: e.target.value })} />
        <FieldError messages={errors[priceKey]} />
      </div>
      <div>
        <label htmlFor={`${id}-cost`} className={LABEL}>Cost price (₱/{per})</label>
        <input id={`${id}-cost`} inputMode="decimal" className={INPUT} placeholder="Optional" maxLength={12} value={cost} aria-invalid={!!errors.costPrice} onChange={(e) => onChange({ costPrice: e.target.value })} />
        <FieldError messages={errors.costPrice} />
      </div>
      <p className={cn('text-sm min-[420px]:col-span-2', margin !== null && margin < 0 ? 'text-destructive' : 'text-foreground')}>
        Margin: <span className="font-semibold">{margin === null ? 'type a price and a cost' : `${margin.toFixed(1)}%`}</span>
        {margin !== null && margin < 0 && ' · the cost is above the price'}
        {deliveryCostCents !== null && <span className="text-muted-foreground"> · uses the latest delivery cost, {peso(deliveryCostCents)}</span>}
      </p>
    </div>
  );
}

const weightText = (g: number) => (g >= 1000 ? `${g / 1000} kg` : `${g} g`);

export type Weights = { choices: number[]; min: string; est: string };
/** A typed gram field → number, or null when blank. */
export const gramsOf = (text: string) => (text.trim() === '' ? null : Number(text));

type WeightFieldsProps = {
  id: string;
  value: Weights;
  onChange: (patch: Partial<Weights>) => void;
  errors: Record<string, string[]>;
  canEditList: boolean;
};

/** Per-kilo products only: the weights customers pick from, the smallest order and how much one piece weighs. */
export function WeightFields({ id, value, onChange, errors, canEditList }: WeightFieldsProps) {
  const { data: list, isError } = useWeightChoices();
  const save = useSaveWeightChoices();
  const [typed, setTyped] = useState<string | null>(null);
  const [listError, setListError] = useState('');
  // A weight taken off the list still shows on products that have it.
  const shown = [...new Set([...(list ?? []), ...value.choices])].sort((a, b) => a - b);

  const closeList = () => {
    setTyped(null);
    setListError('');
  };
  const onSaveList = () => {
    const choices = (typed ?? '').split(/[,\s]+/).filter(Boolean).map(Number);
    if (!choices.length || choices.some((n) => !Number.isInteger(n) || n < 50 || n > 20_000)) {
      setListError('Type grams from 50 to 20000, separated by commas');
      return;
    }
    save.mutate(choices, {
      onSuccess: () => {
        closeList();
        toast.success('Weight list saved');
      },
      onError: (err) => setListError(apiMessage(err)),
    });
  };

  return (
    <div className="space-y-4">
      <div role="group" aria-label="Weight choices">
        <div className="flex items-center justify-between gap-2">
          <span className={LABEL}>Weight choices</span>
          {canEditList && typed === null && list && (
            <button type="button" className="text-xs font-semibold text-primary hover:underline" onClick={() => setTyped(list.join(', '))}>
              Edit list
            </button>
          )}
        </div>
        {isError && <FieldError messages={['The weight list could not be loaded. Refresh the page.']} />}
        <div className="mt-1.5 flex flex-wrap gap-2">
          {shown.map((g) => {
            const on = value.choices.includes(g);
            return (
              <label key={g} className={cn('inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm', on ? 'border-primary bg-primary/5' : 'border-border')}>
                <input
                  type="checkbox"
                  className="accent-primary"
                  checked={on}
                  onChange={() => onChange({ choices: on ? value.choices.filter((x) => x !== g) : [...value.choices, g].sort((a, b) => a - b) })}
                />
                {weightText(g)}
              </label>
            );
          })}
        </div>
        <FieldError messages={errors.weightChoicesG} />
        {typed !== null && (
          <div className="mt-3 rounded-lg border border-border bg-muted p-3">
            <label htmlFor={`${id}-list`} className={LABEL}>Weights to choose from (grams)</label>
            <input
              id={`${id}-list`}
              className={INPUT}
              value={typed}
              aria-invalid={!!listError}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault(); // Enter would save the product instead
                onSaveList();
              }}
            />
            <p className={HINT}>For every product. Separate with commas. Products keep the weights they already have.</p>
            {listError && <FieldError messages={[listError]} />}
            <div className="mt-3 flex gap-2">
              <Button type="button" size="sm" disabled={save.isPending} onClick={onSaveList}>Save list</Button>
              <Button type="button" size="sm" variant="outline" onClick={closeList}>Cancel</Button>
            </div>
          </div>
        )}
      </div>
      <div className="grid grid-cols-1 items-end gap-4 min-[420px]:grid-cols-2">
        {([['min', 'Minimum weight (g)', 'minWeightG'], ['est', 'Est. weight per piece (g)', 'estWeightG']] as const).map(([key, label, field]) => (
          <div key={key}>
            <label htmlFor={`${id}-${key}`} className={LABEL}>{label}</label>
            <input
              id={`${id}-${key}`}
              inputMode="numeric"
              className={INPUT}
              placeholder="Optional"
              maxLength={5}
              value={value[key]}
              aria-invalid={!!errors[field]}
              onChange={(e) => onChange({ [key]: e.target.value.replace(/\D/g, '') })}
            />
            <FieldError messages={errors[field]} />
          </div>
        ))}
      </div>
    </div>
  );
}

export type BranchDraft = { price: string; restockLevel: string };

type BranchFieldsProps = {
  unit: ProductUnit;
  basePrice: string;
  rows: { id: string; name: string; draft: BranchDraft; online: React.ReactNode }[];
  onChange: (branchId: string, patch: Partial<BranchDraft>) => void;
  canPrice: boolean;
  canRestock: boolean;
  errors?: string[];
};

/** One row per branch: its own price (blank = base price), the online switch and when to restock. */
export function BranchFields({ unit, basePrice, rows, onChange, canPrice, canRestock, errors }: BranchFieldsProps) {
  return (
    <div role="group" aria-label="Per branch">
      <span className={LABEL}>Per branch</span>
      <ul className="mt-2 space-y-3">
        {rows.map((b) => (
          <li key={b.id} className="rounded-lg border border-border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold text-foreground">{b.name}</span>
              {b.online}
            </div>
            <div className="mt-2 grid grid-cols-2 gap-3">
              <label className="text-xs text-muted-foreground">
                Price (₱)
                <input
                  inputMode="decimal"
                  aria-label={`Price at ${b.name}`}
                  className={cn(FIELD, 'mt-1 h-10')}
                  disabled={!canPrice}
                  maxLength={12}
                  placeholder={priceInput(centsOf(basePrice)) || 'Base price'}
                  value={b.draft.price}
                  onChange={(e) => onChange(b.id, { price: e.target.value })}
                />
              </label>
              <label className="text-xs text-muted-foreground">
                Restock level ({UNIT_LABEL[unit]})
                <input
                  inputMode="decimal"
                  aria-label={`Restock level at ${b.name}`}
                  className={cn(FIELD, 'mt-1 h-10')}
                  disabled={!canRestock}
                  maxLength={12}
                  placeholder="0"
                  value={b.draft.restockLevel}
                  onChange={(e) => onChange(b.id, { restockLevel: e.target.value })}
                />
              </label>
            </div>
          </li>
        ))}
      </ul>
      <FieldError messages={errors} />
      <p className={HINT}>A blank price uses the base price.</p>
    </div>
  );
}
