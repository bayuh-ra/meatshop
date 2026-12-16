'use client';

// The Details tab of a product: active switch, website fields, photos, cut options, POS details and the branch switches.

import { useRef, useState } from 'react';
import { ImagePlus, Star, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { CategoryRow } from '@/types/category';
import type { CutRow } from '@/types/cut';
import { STORAGE_TYPES, type ProductDetailRow, type StorageType } from '@/types/product';
import { useProductPhotos, useUpdateProduct } from '@/hooks/use-products';
import { useWarnBeforeLeaving } from '@/hooks/use-warn-before-leaving';
import { fromBaseUnits } from '@/schema/inventory';
import { changedFields } from '@/lib/changed-fields';
import { ApiError } from '@/lib/api-client';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import { CARD, FIELD, LABEL, apiMessage } from '@/app/internal/catalog/_components/form-styles';
import {
  BranchFields, CategoryFields, FieldError, PriceFields, TaxField, WeightFields, centsOf, gramsOf, priceInput, type BranchDraft, type Weights,
} from './product-fields';
import { BranchSwitch } from './online-switch';
import { ProductDelete } from './product-delete';

const STORAGE_LABEL: Record<StorageType, string> = { fresh: 'Fresh / chilled', frozen: 'Frozen', shelf: 'Shelf-stable' };
const SECTION_TITLE = 'text-base font-semibold text-foreground';
const MAX_PHOTOS = 4;
const MAX_PHOTO_BYTES = 4 * 1024 * 1024; // keep in step with lib/storage.ts

type Props = {
  product: ProductDetailRow;
  categories: CategoryRow[];
  cuts: CutRow[];
  /** May change prices and the online switch per branch. */
  canSwitch: boolean;
  canRestock: boolean;
  /** Shows the Delete button in the save bar. */
  canDelete: boolean;
  /** Cost of the latest delivery, null before the first one. */
  deliveryCostCents: number | null;
};

/** Products added before base prices existed show their first branch's price. */
const baseOf = (p: ProductDetailRow) => p.basePriceCents ?? p.branches[0]?.priceCents ?? null;
const restockText = (p: ProductDetailRow, reorderPoint: number) => (reorderPoint ? fromBaseUnits(p.unit, reorderPoint) : '');

export function ProductEditor({ product: p, categories, cuts, canSwitch, canRestock, canDelete, deliveryCostCents }: Props) {
  const update = useUpdateProduct();
  const photos = useProductPhotos(p.id);
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(p.name);
  const [description, setDescription] = useState(p.description ?? '');
  const [size, setSize] = useState(p.size ?? '');
  const [categoryId, setCategoryId] = useState(p.categoryId ?? '');
  const [storage, setStorage] = useState<StorageType>(p.storage);
  const [weights, setWeights] = useState<Weights>({ choices: p.weightChoicesG, min: p.minWeightG?.toString() ?? '', est: p.estWeightG?.toString() ?? '' });
  const [basePrice, setBasePrice] = useState(priceInput(baseOf(p)));
  const [costPrice, setCostPrice] = useState(priceInput(p.costPriceCents));
  /** Per branch, as typed. A branch at the base price is shown blank. */
  const [at, setAt] = useState<Record<string, BranchDraft>>(() =>
    Object.fromEntries(p.branches.map((b) => [b.branchId, { price: b.priceCents === baseOf(p) ? '' : priceInput(b.priceCents), restockLevel: restockText(p, b.reorderPoint) }])),
  );
  /** The branch prices and levels this form opened with, or last saved. */
  const [branchesBefore, setBranchesBefore] = useState(() => p.branches.map((b) => ({ branchId: b.branchId, cents: b.priceCents, restockLevel: restockText(p, b.reorderPoint) })));
  const [cutIds, setCutIds] = useState<string[]>(p.cutOptionIds);
  const [isActive, setIsActive] = useState(p.isActive);
  const [posName, setPosName] = useState(p.posName);
  const [barcode, setBarcode] = useState(p.barcode ?? '');
  const [taxCode, setTaxCode] = useState(p.posTaxCode ?? '');
  const [discount, setDiscount] = useState(p.specialDiscountEligible);
  /** What the form opened with, or last saved. Only differences are sent, so an old form can't undo someone else's change. */
  const [before, setBefore] = useState<Record<string, unknown>>(() => ({
    name: p.name, description: p.description ?? '', size: p.size ?? '', categoryId: p.categoryId ?? '', storage: p.storage, isActive: p.isActive,
    posName: p.posName, barcode: p.barcode ?? '', posTaxCode: p.posTaxCode ?? '', specialDiscountEligible: p.specialDiscountEligible,
    cutOptionIds: p.cutOptionIds, weightChoicesG: p.weightChoicesG, minWeightG: p.minWeightG, estWeightG: p.estWeightG,
    basePrice: priceInput(baseOf(p)), costPrice: priceInput(p.costPriceCents),
  }));
  const [errors, setErrors] = useState<Record<string, string[]>>({});

  /** What is typed now, against what was last saved: asks before leaving with unsaved changes. */
  const typed = JSON.stringify([name, description, size, categoryId, storage, weights, basePrice, costPrice, at, cutIds, isActive, posName, barcode, taxCode, discount]);
  const [savedForm, setSavedForm] = useState(typed);
  const isDirty = typed !== savedForm;
  useWarnBeforeLeaving(isDirty, 'Your changes to this product are not saved.');

  const category = categories.find((c) => c.id === categoryId);
  const topId = category ? (category.parentId ?? category.id) : null;
  const offered = topId ? cuts.filter((c) => c.isActive && c.categories.some((k) => k.id === topId)) : [];

  const onSave = (e: React.FormEvent) => {
    e.preventDefault();
    const values: Record<string, unknown> = {
      name,
      description,
      size,
      storage,
      isActive,
      posName,
      barcode,
      posTaxCode: taxCode,
      specialDiscountEligible: discount,
      basePrice,
      costPrice,
      cutOptionIds: cutIds.filter((id) => offered.some((c) => c.id === id)),
    };
    if (categoryId) values.categoryId = categoryId;
    if (p.soldByWeight) {
      values.weightChoicesG = weights.choices;
      values.minWeightG = gramsOf(weights.min);
      values.estWeightG = gramsOf(weights.est);
    }
    setErrors({});
    const fieldChanges = changedFields(before, values);
    // A blank branch price follows the base price, so changing the base changes those branches too.
    const branchChanges = branchesBefore.flatMap(({ branchId, cents, restockLevel }) => {
      const draft = at[branchId];
      const price = draft.price.trim() || basePrice;
      const change: { price?: string; restockLevel?: string } = {};
      if (canSwitch && centsOf(price) !== cents) change.price = price;
      if (canRestock && draft.restockLevel.trim() !== restockLevel) change.restockLevel = draft.restockLevel.trim();
      return Object.keys(change).length ? [{ branchId, oldCents: cents, ...change }] : [];
    });
    const changes = { ...fieldChanges, ...(branchChanges.length ? { branches: branchChanges } : {}) };
    if (!Object.keys(changes).length) {
      setSavedForm(typed);
      toast.success('Nothing to save');
      return;
    }
    update.mutate(
      { id: p.id, values: changes },
      {
        onSuccess: () => {
          setBefore((cur) => ({ ...cur, ...fieldChanges }));
          setBranchesBefore((cur) =>
            cur.map((b) => {
              const c = branchChanges.find((x) => x.branchId === b.branchId);
              return { ...b, cents: c?.price ? (centsOf(c.price) ?? b.cents) : b.cents, restockLevel: c?.restockLevel ?? b.restockLevel };
            }),
          );
          setSavedForm(typed);
          toast.success(`${name.trim() || p.name} saved`);
        },
        onError: (err) => {
          if (err instanceof ApiError && err.fields) setErrors(err.fields);
          toast.error(apiMessage(err));
        },
      },
    );
  };

  const onPhoto = (file?: File) => {
    if (!file) return;
    if (file.size > MAX_PHOTO_BYTES) {
      toast.error('Photo must be 4 MB or smaller');
      return;
    }
    photos.add.mutate(file, { onError: (err) => toast.error(apiMessage(err)) });
  };

  const makeMain = (id: string) =>
    photos.reorder.mutate([id, ...p.photos.filter((ph) => ph.id !== id).map((ph) => ph.id)], { onError: (err) => toast.error(apiMessage(err)) });

  return (
    <form onSubmit={onSave} noValidate aria-label={`Edit ${p.name}`}>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <section className={cn(CARD, 'space-y-4')} aria-labelledby="p-details-title">
            <h2 id="p-details-title" className={SECTION_TITLE}>Product details</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="p-name" className={LABEL}>Display name</label>
                <input id="p-name" className={cn(FIELD, 'mt-1.5 h-11')} value={name} maxLength={80} aria-invalid={!!errors.name} onChange={(e) => setName(e.target.value)} />
                <FieldError messages={errors.name} />
              </div>
              <div>
                <label htmlFor="p-size" className={LABEL}>{p.unit === 'pack' ? 'Pack size or range' : 'Size'}</label>
                <input id="p-size" className={cn(FIELD, 'mt-1.5 h-11')} placeholder={p.unit === 'pack' ? 'e.g. 500g–550g' : 'e.g. 1 L'} value={size} maxLength={40} onChange={(e) => setSize(e.target.value)} />
                <FieldError messages={errors.size} />
              </div>
            </div>
            <div>
              <label htmlFor="p-desc" className={LABEL}>Description</label>
              <textarea id="p-desc" rows={2} className={cn(FIELD, 'mt-1.5 py-2.5')} value={description} maxLength={1000} onChange={(e) => setDescription(e.target.value)} />
              <FieldError messages={errors.description} />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <CategoryFields id="p" categories={categories} value={categoryId} errors={errors.categoryId} onChange={setCategoryId} />
              <div>
                <label htmlFor="p-storage" className={LABEL}>Storage</label>
                <select id="p-storage" className={cn(FIELD, 'mt-1.5 h-11')} value={storage} onChange={(e) => setStorage(e.target.value as StorageType)}>
                  {STORAGE_TYPES.map((s) => (
                    <option key={s} value={s}>{STORAGE_LABEL[s]}</option>
                  ))}
                </select>
              </div>
            </div>
            {p.soldByWeight && <WeightFields id="p" value={weights} errors={errors} canEditList onChange={(patch) => setWeights((cur) => ({ ...cur, ...patch }))} />}
            <fieldset>
              <legend className={LABEL}>Cut options</legend>
              {offered.length === 0 ? (
                <p className="mt-1 text-sm text-muted-foreground">{topId ? 'No cuts offered on this category.' : 'Pick a category first.'}</p>
              ) : (
                <div className="mt-2 flex flex-wrap gap-2">
                  {offered.map((c) => {
                    const on = cutIds.includes(c.id);
                    return (
                      <label key={c.id} className={cn('inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm', on ? 'border-primary bg-primary/5' : 'border-border')}>
                        <input type="checkbox" className="accent-primary" checked={on} onChange={() => setCutIds((ids) => (on ? ids.filter((x) => x !== c.id) : [...ids, c.id]))} />
                        {c.name}
                      </label>
                    );
                  })}
                </div>
              )}
              <FieldError messages={errors.cutOptionIds} />
            </fieldset>
          </section>

          <fieldset className={CARD} aria-labelledby="p-pos-title">
            <h2 id="p-pos-title" className={SECTION_TITLE}>Receipt and POS details</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">If you change these, change them in iBS too. The item code and how it is sold can&apos;t be changed.</p>
            <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="p-pos" className={LABEL}>Receipt name</label>
                <input id="p-pos" className={cn(FIELD, 'mt-1.5 h-11')} value={posName} maxLength={200} aria-invalid={!!errors.posName} onChange={(e) => setPosName(e.target.value)} />
                <FieldError messages={errors.posName} />
              </div>
              <div>
                <label htmlFor="p-barcode" className={LABEL}>Barcode</label>
                <input id="p-barcode" className={cn(FIELD, 'mt-1.5 h-11')} value={barcode} maxLength={60} onChange={(e) => setBarcode(e.target.value)} />
                <FieldError messages={errors.barcode} />
              </div>
              <TaxField id="p" value={taxCode} errors={errors.posTaxCode} onChange={setTaxCode} />
            </div>
            <label className="mt-4 flex items-center gap-2 text-sm text-foreground">
              <Checkbox checked={discount} onCheckedChange={(c) => setDiscount(c === true)} />
              Senior / PWD discount applies
            </label>
          </fieldset>
        </div>

        <div className="min-w-0 space-y-4">
          <section className={CARD} aria-label="Status and price">
            <h2 className={SECTION_TITLE}>Selling</h2>
            <label className="mt-3 flex items-center gap-2 text-sm font-semibold text-foreground">
              <input type="checkbox" role="switch" className="size-4 accent-primary" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
              Active
            </label>
            <p className="mt-1 text-xs text-muted-foreground">Inactive products can&apos;t be sold. Switching this off also takes the product offline at every branch.</p>
            <div className="mt-3 border-t border-border pt-3">
              <PriceFields
                id="p"
                unit={p.unit}
                price={basePrice}
                cost={costPrice}
                deliveryCostCents={deliveryCostCents}
                errors={errors}
                priceKey="basePrice"
                onChange={(patch) => {
                  if (patch.price !== undefined) setBasePrice(patch.price);
                  if (patch.costPrice !== undefined) setCostPrice(patch.costPrice);
                }}
              />
            </div>
            {p.branches.length > 0 && (
              <div className="mt-3 border-t border-border pt-3">
                <BranchFields
                  unit={p.unit}
                  basePrice={basePrice}
                  canPrice={canSwitch}
                  canRestock={canRestock}
                  errors={errors.branches}
                  onChange={(id, patch) => setAt((cur) => ({ ...cur, [id]: { ...cur[id], ...patch } }))}
                  rows={p.branches.filter((b) => at[b.branchId]).map((b) => ({
                    id: b.branchId,
                    name: b.branchName,
                    draft: at[b.branchId],
                    online: <BranchSwitch product={p} branch={b} disabled={!canSwitch} label="Online · saves right away" />,
                  }))}
                />
              </div>
            )}
          </section>

          <section className={CARD} aria-labelledby="p-photos-title">
            <h2 id="p-photos-title" className={SECTION_TITLE}>Photos</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Up to 4. The first is the main photo. JPEG, PNG or WebP, 4 MB max.</p>
            <div className="mt-3 grid grid-cols-2 gap-3">
              {p.photos.map((ph, i) => (
                <div key={ph.id} className="relative aspect-4/3 overflow-hidden rounded-lg border border-border">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={ph.url} alt={`${p.name} photo ${i + 1}`} className="size-full object-cover" />
                  <div className="absolute inset-x-0 bottom-0 flex justify-between bg-black/50">
                    <button type="button" aria-label={i === 0 ? 'Main photo' : 'Make main photo'} disabled={i === 0 || photos.reorder.isPending} onClick={() => makeMain(ph.id)} className="flex size-9 items-center justify-center text-white disabled:opacity-100">
                      <Star className={cn('size-4', i === 0 && 'fill-current')} />
                    </button>
                    <button type="button" aria-label="Remove photo" disabled={photos.remove.isPending} onClick={() => photos.remove.mutate(ph.id, { onError: (err) => toast.error(apiMessage(err)) })} className="flex size-9 items-center justify-center text-white">
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </div>
              ))}
              {p.photos.length < MAX_PHOTOS && (
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={photos.add.isPending}
                  className="flex aspect-4/3 flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border text-xs text-muted-foreground hover:bg-muted"
                >
                  <ImagePlus className="size-5" />
                  {photos.add.isPending ? 'Uploading…' : 'Add photo'}
                </button>
              )}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              aria-label="Product photo"
              onChange={(e) => {
                onPhoto(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </section>
        </div>
      </div>

      {/* Stays in view, so Save and Delete are reachable without scrolling. */}
      <div className="sticky bottom-3 z-10 mt-4 flex items-center justify-between gap-3 rounded-xl border border-border bg-card py-2 pl-4 pr-2 shadow-md">
        <p role="status" className="text-sm text-muted-foreground">{isDirty ? 'You have unsaved changes' : 'No unsaved changes'}</p>
        <div className="flex items-center gap-2">
          {canDelete && <ProductDelete product={p} />}
          <Button type="submit" className="h-11 px-8" disabled={update.isPending}>
            {update.isPending ? 'Saving…' : 'Save'}
          </Button>
        </div>
      </div>
    </form>
  );
}
