'use client';

// The Add product pop-up: new items start here, then staff type the same item into iBS so the POS can print receipts for it.

import { useState } from 'react';
import { toast } from 'sonner';
import type { CategoryRow } from '@/types/category';
import { STORAGE_TYPES, type StorageType } from '@/types/product';
import type { TaxCode } from '@/lib/tax-codes';
import { useCreateProduct, type CreateProductValues } from '@/hooks/use-products';
import { parsePrice, peso } from '@/lib/ibs/plan-import';
import { ApiError } from '@/lib/api-client';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import { FIELD, LABEL, apiMessage } from '@/app/internal/catalog/_components/form-styles';
import { BranchFields, CategoryFields, FieldError, PriceFields, TaxField, WeightFields, gramsOf, type BranchDraft, type Weights } from './product-fields';

const STORAGE_LABEL: Record<StorageType, string> = { fresh: 'Fresh / chilled', frozen: 'Frozen', shelf: 'Shelf-stable' };
type Unit = CreateProductValues['unit'];
const SOLD_BY: { unit: Unit; label: string }[] = [
  { unit: 'kg', label: 'Per kilo' },
  { unit: 'pack', label: 'Per pack' },
  { unit: 'piece', label: 'Per piece' },
];
const EMPTY = {
  posName: '', name: '', categoryId: '', storage: 'fresh' as StorageType, unit: 'kg' as Unit, price: '', costPrice: '', barcode: '',
  posTaxCode: 'NV' as TaxCode, size: '', description: '', specialDiscountEligible: false,
};
const NO_WEIGHTS: Weights = { choices: [], min: '', est: '' };
const NEW_BRANCH: BranchDraft & { online: boolean } = { price: '', restockLevel: '', online: false };
/** Everything fits one screen from a tablet up: two or three columns, shorter fields, and a long branch list scrolls by itself. */
const COLUMNS = cn(
  'grid grid-cols-1 gap-6 md:grid-cols-2 md:gap-x-6 md:gap-y-4 lg:grid-cols-3',
  'md:[&_.h-10]:h-9 md:[&_.h-11]:h-9',
  'md:[&_ul]:-mx-1 md:[&_ul]:max-h-[max(8.5rem,calc(100dvh-47rem))] lg:[&_ul]:max-h-[max(8.5rem,calc(100dvh-32rem))] md:[&_ul]:overflow-y-auto md:[&_ul]:px-1',
);
const HEADING = 'border-b border-border pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground';
const WEIGHT_KEYS = ['weightChoicesG', 'minWeightG', 'estWeightG'];

type Saved = { id: string; sku: string; posName: string; unit: Unit; price: string; online: boolean };
const priceText = (text: string) => {
  const p = parsePrice(text);
  return 'cents' in p ? peso(p.cents) : text;
};

type Props = {
  categories: CategoryRow[];
  branches: { id: string; name: string }[];
  canSwitch: boolean;
  onClose: () => void;
  /** Something was typed, so closing should ask first. */
  onTyped: () => void;
  /** After a save the pop-up shows what to type into iBS; Add another goes back to the form. */
  onStep: (step: 'form' | 'saved') => void;
  onEdit?: (id: string) => void;
};

export function ProductCreate({ categories, branches, canSwitch, onClose, onTyped, onStep, onEdit }: Props) {
  const create = useCreateProduct();
  const [v, setV] = useState(EMPTY);
  const [weights, setWeights] = useState(NO_WEIGHTS);
  const [at, setAt] = useState<Record<string, typeof NEW_BRANCH>>({});
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [saved, setSaved] = useState<Saved | null>(null);
  /** A field's error goes away once it is edited. */
  const clearErrors = (keys: string[]) => setErrors((cur) => Object.fromEntries(Object.entries(cur).filter(([k]) => !keys.includes(k))));
  const set = (patch: Partial<typeof EMPTY>) => {
    setV((cur) => ({ ...cur, ...patch }));
    clearErrors(Object.keys(patch));
  };
  const setBranch = (id: string, patch: Partial<typeof NEW_BRANCH>) => {
    setAt((cur) => ({ ...cur, [id]: { ...(cur[id] ?? NEW_BRANCH), ...patch } }));
    clearErrors(['branches']);
  };

  const onSave = (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    const values: CreateProductValues = {
      ...v,
      ...(v.unit === 'kg' ? { weightChoicesG: weights.choices, minWeightG: gramsOf(weights.min), estWeightG: gramsOf(weights.est) } : {}),
      branches: branches.map((b) => ({ branchId: b.id, ...(at[b.id] ?? NEW_BRANCH) })),
    };
    create.mutate(values, {
      onSuccess: ({ id, sku }) => {
        setSaved({ id, sku, posName: v.posName.trim(), unit: v.unit, price: v.price, online: branches.some((b) => at[b.id]?.online) });
        onStep('saved');
        toast.success(`${v.name.trim()} added`);
      },
      onError: (err) => {
        const fields = err instanceof ApiError ? err.fields : undefined;
        if (fields) setErrors(fields);
        toast.error(err instanceof ApiError && err.code === 'VALIDATION' && fields ? 'Check the fields in red' : apiMessage(err));
      },
    });
  };

  if (saved) {
    return (
      <section aria-label="Now type this into iBS">
        <h3 className="text-lg font-semibold text-foreground">Now type this into iBS</h3>
        <p className="mt-1 text-sm text-muted-foreground">Use the same item code, so receipts match the webapp.</p>
        <dl className="mt-3 space-y-2 rounded-lg bg-muted p-3 text-sm">
          {[
            ['Item code', saved.sku],
            ['Receipt name', saved.posName],
            ['Unit', saved.unit === 'kg' ? 'Kilo' : 'PC'],
            ['Price', priceText(saved.price)],
          ].map(([k, value]) => (
            <div key={k} className="flex justify-between gap-4">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="min-w-0 break-words text-right font-semibold text-foreground">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-sm text-muted-foreground">{saved.online ? 'The product is online. Add a photo so shoppers can see it.' : 'The product is offline. Add a photo, then switch it online.'}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {onEdit && <Button type="button" onClick={() => onEdit(saved.id)}>Add photo and details</Button>}
          <Button type="button" variant="outline" onClick={() => { onStep('form'); setSaved(null); setV(EMPTY); setWeights(NO_WEIGHTS); setAt({}); }}>Add another</Button>
          <Button type="button" variant="outline" onClick={onClose}>Done</Button>
        </div>
      </section>
    );
  }

  const text = (key: 'posName' | 'name' | 'barcode' | 'size', label: string, maxLength: number, placeholder?: string) => (
    <div>
      <label htmlFor={`n-${key}`} className={LABEL}>{label}</label>
      <input
        id={`n-${key}`}
        className={cn(FIELD, 'mt-1.5 h-11')}
        value={v[key]}
        maxLength={maxLength}
        placeholder={placeholder}
        aria-invalid={!!errors[key]}
        onChange={(e) => set({ [key]: e.target.value })}
      />
      <FieldError messages={errors[key]} />
    </div>
  );

  return (
    <form onSubmit={onSave} onChange={onTyped} noValidate aria-label="Add product">
      <div className={COLUMNS}>
        <section aria-labelledby="n-item" className="min-w-0 space-y-3">
          <h3 id="n-item" className={HEADING}>Item</h3>
          {text('posName', 'Receipt name', 200, 'e.g. PORK BELLY')}
          {text('name', 'Display name', 80, 'What shoppers see')}
          <CategoryFields id="n" categories={categories} value={v.categoryId} errors={errors.categoryId} onChange={(categoryId) => set({ categoryId })} />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="n-storage" className={LABEL}>Storage</label>
              <select id="n-storage" className={cn(FIELD, 'mt-1.5 h-11')} value={v.storage} onChange={(e) => set({ storage: e.target.value as StorageType })}>
                {STORAGE_TYPES.map((s) => (
                  <option key={s} value={s}>{STORAGE_LABEL[s]}</option>
                ))}
              </select>
            </div>
            <TaxField id="n" value={v.posTaxCode} errors={errors.posTaxCode} onChange={(code) => set({ posTaxCode: code as TaxCode })} />
          </div>
        </section>

        <section aria-labelledby="n-selling" className="min-w-0 space-y-3">
          <h3 id="n-selling" className={HEADING}>Selling</h3>
          <fieldset>
            <legend className={LABEL}>Sold by</legend>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              {SOLD_BY.map((o) => (
                <label key={o.unit} className={cn('flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-1 py-2.5 text-sm md:py-2', v.unit === o.unit ? 'border-primary bg-primary/5 font-semibold' : 'border-border')}>
                  <input type="radio" name="n-unit" className="accent-primary" checked={v.unit === o.unit} onChange={() => { set({ unit: o.unit, size: '' }); clearErrors([...WEIGHT_KEYS, 'branches']); }} />
                  {o.label}
                </label>
              ))}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">Can&apos;t be changed later.</p>
          </fieldset>
          {v.unit === 'kg' && (
            <WeightFields id="n" value={weights} errors={errors} canEditList={!!onEdit} onChange={(patch) => { setWeights((cur) => ({ ...cur, ...patch })); clearErrors(WEIGHT_KEYS); }} />
          )}
          {v.unit === 'pack' && text('size', 'Pack size or range', 40, 'e.g. 500g–550g')}
          <PriceFields id="n" unit={v.unit} price={v.price} cost={v.costPrice} errors={errors} priceKey="price" onChange={set} />
        </section>

        <section aria-labelledby="n-more" className="min-w-0 space-y-3 md:col-span-2 lg:col-span-1">
          <h3 id="n-more" className={HEADING}>{branches.length > 0 ? 'Branches and extras' : 'Extras'}</h3>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-x-6 lg:grid-cols-1">
            {branches.length > 0 && (
              <BranchFields
                unit={v.unit}
                basePrice={v.price}
                canPrice
                canRestock
                errors={errors.branches}
                onChange={setBranch}
                rows={branches.map((b) => ({
                  id: b.id,
                  name: b.name,
                  draft: at[b.id] ?? NEW_BRANCH,
                  online: canSwitch && (
                    <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                      <input type="checkbox" role="switch" className="size-4 accent-primary" aria-label={`Online at ${b.name}`} checked={at[b.id]?.online ?? false} onChange={(e) => setBranch(b.id, { online: e.target.checked })} />
                      Online
                    </label>
                  ),
                }))}
              />
            )}
            <div className="space-y-3">
              <div className={cn('grid gap-3', v.unit !== 'pack' && 'grid-cols-2')}>
                {text('barcode', 'Barcode', 60, 'Optional')}
                {v.unit !== 'pack' && text('size', 'Size', 40, 'e.g. 1 L')}
              </div>
              <div>
                <label htmlFor="n-desc" className={LABEL}>Description</label>
                <textarea id="n-desc" rows={2} className={cn(FIELD, 'mt-1.5 block resize-none py-2')} placeholder="Optional" value={v.description} maxLength={1000} onChange={(e) => set({ description: e.target.value })} />
              </div>
              <label className="flex items-center gap-2 text-sm text-foreground">
                <Checkbox checked={v.specialDiscountEligible} onCheckedChange={(c) => set({ specialDiscountEligible: c === true })} />
                Senior / PWD discount applies
              </label>
            </div>
          </div>
        </section>
      </div>
      <div className="sticky -bottom-6 z-10 -mx-6 mt-6 -mb-6 flex justify-end gap-2 rounded-b-xl border-t border-border bg-white px-6 py-4 md:mt-4 md:py-3">
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={create.isPending}>{create.isPending ? 'Saving…' : 'Add product'}</Button>
      </div>
    </form>
  );
}
