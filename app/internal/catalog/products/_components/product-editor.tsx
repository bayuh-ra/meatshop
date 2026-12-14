'use client';

// Side editor: iBS block (read only), website fields, photos, cut options and the branch switches.

import { useRef, useState } from 'react';
import { ImagePlus, Star, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import type { CategoryRow } from '@/types/category';
import type { CutRow } from '@/types/cut';
import { STORAGE_TYPES, type ProductRow, type StorageType } from '@/types/product';
import { useProductPhotos, useUpdateProduct } from '@/hooks/use-products';
import { ApiError } from '@/lib/api-client';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { CARD, FIELD, LABEL, apiMessage, peso } from '@/app/internal/catalog/_components/form-styles';
import { BranchSwitch, unitLabel } from './product-list';

const STORAGE_LABEL: Record<StorageType, string> = { fresh: 'Fresh / chilled', frozen: 'Frozen', shelf: 'Shelf-stable' };
const MAX_PHOTOS = 4;
const MAX_PHOTO_BYTES = 4 * 1024 * 1024; // keep in step with lib/storage.ts

type Props = { product: ProductRow; categories: CategoryRow[]; cuts: CutRow[]; canSwitch: boolean; onClose: () => void };

function FieldError({ messages }: { messages?: string[] }) {
  if (!messages?.length) return null;
  return (
    <p role="alert" className="mt-1.5 text-xs text-destructive">
      {messages[0]}
    </p>
  );
}

const gramsText = (a: number[]) => a.join(', ');
function parseGrams(text: string): number[] | null {
  const parts = text.split(/[,\s]+/).filter(Boolean);
  const nums = parts.map(Number);
  return nums.every((n) => Number.isInteger(n)) ? nums : null;
}

export function ProductEditor({ product: p, categories, cuts, canSwitch, onClose }: Props) {
  const update = useUpdateProduct();
  const photos = useProductPhotos(p.id);
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(p.name);
  const [description, setDescription] = useState(p.description ?? '');
  const [size, setSize] = useState(p.size ?? '');
  const [categoryId, setCategoryId] = useState(p.categoryId ?? '');
  const [storage, setStorage] = useState<StorageType>(p.storage);
  const [weights, setWeights] = useState(gramsText(p.weightChoicesG));
  const [minWeight, setMinWeight] = useState(p.minWeightG?.toString() ?? '');
  const [cutIds, setCutIds] = useState<string[]>(p.cutOptionIds);
  const [errors, setErrors] = useState<Record<string, string[]>>({});

  const category = categories.find((c) => c.id === categoryId);
  const topId = category ? (category.parentId ?? category.id) : null;
  const offered = topId ? cuts.filter((c) => c.isActive && c.categories.some((k) => k.id === topId)) : [];
  const options = [...categories].sort((a, b) => (a.parentName ?? a.name).localeCompare(b.parentName ?? b.name) || a.sortOrder - b.sortOrder);
  const price = p.branches[0]?.priceCents;

  const onSave = (e: React.FormEvent) => {
    e.preventDefault();
    const values: Record<string, unknown> = {
      name,
      description,
      size,
      storage,
      cutOptionIds: cutIds.filter((id) => offered.some((c) => c.id === id)),
    };
    if (categoryId && categoryId !== p.categoryId) values.categoryId = categoryId;
    if (p.soldByWeight) {
      const w = parseGrams(weights);
      if (!w) {
        setErrors({ weightChoicesG: ['Use whole grams, e.g. 500, 1000'] });
        return;
      }
      values.weightChoicesG = w;
      values.minWeightG = minWeight.trim() === '' ? null : Number(minWeight);
    }
    setErrors({});
    update.mutate(
      { id: p.id, values },
      {
        onSuccess: () => toast.success(`${name.trim() || p.name} saved`),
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
    <form onSubmit={onSave} noValidate className={CARD} aria-label={`Edit ${p.name}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold tracking-[0.12em] text-brand-accent uppercase">Product · {p.sku}</p>
          <h2 className="mt-1 font-display! text-3xl leading-tight break-words text-brand-ink">{name.trim() || p.name}</h2>
        </div>
        <Button type="button" variant="ghost" size="icon" aria-label="Close editor" onClick={onClose}>
          <X />
        </Button>
      </div>

      <section className="mt-4 rounded-lg bg-muted p-3 text-sm" aria-label="From iBS">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">From iBS (read only)</p>
        <p className="mt-1 text-foreground">
          Code {p.sku} · {p.posName}
        </p>
        <p className="text-foreground">
          {price === undefined ? 'No price yet' : `${peso(price)} per ${unitLabel(p)}`} · Tax {p.posTaxCode ?? '—'} · SC/PWD {p.specialDiscountEligible ? '✓' : '✗'}
          {!p.isActive && <span className="text-destructive"> · Inactive in iBS</span>}
        </p>
        {p.barcode && <p className="text-muted-foreground">Barcode {p.barcode}</p>}
      </section>

      <div className="mt-5 space-y-5">
        <div>
          <label htmlFor="p-name" className={LABEL}>Display name</label>
          <input id="p-name" className={cn(FIELD, 'mt-1.5 h-11')} value={name} maxLength={80} aria-invalid={!!errors.name} onChange={(e) => setName(e.target.value)} />
          <FieldError messages={errors.name} />
        </div>

        <div>
          <label htmlFor="p-desc" className={LABEL}>Description</label>
          <textarea id="p-desc" rows={3} className={cn(FIELD, 'mt-1.5 py-2.5')} value={description} maxLength={1000} onChange={(e) => setDescription(e.target.value)} />
          <FieldError messages={errors.description} />
        </div>

        <div>
          <label htmlFor="p-size" className={LABEL}>Size or pack</label>
          <input id="p-size" className={cn(FIELD, 'mt-1.5 h-11')} placeholder="e.g. 500 g pack" value={size} maxLength={40} onChange={(e) => setSize(e.target.value)} />
          <FieldError messages={errors.size} />
        </div>

        <div>
          <p className={LABEL}>Photos</p>
          <p className="mt-0.5 text-xs text-muted-foreground">Up to 4. The first is the main photo. JPEG, PNG or WebP, 4 MB max.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {p.photos.map((ph, i) => (
              <div key={ph.id} className="relative size-20 overflow-hidden rounded-lg border border-border">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={ph.url} alt={`${p.name} photo ${i + 1}`} className="size-full object-cover" />
                <div className="absolute inset-x-0 bottom-0 flex justify-between bg-black/50 p-0.5">
                  <button type="button" aria-label={i === 0 ? 'Main photo' : 'Make main photo'} disabled={i === 0 || photos.reorder.isPending} onClick={() => makeMain(ph.id)} className="text-white disabled:opacity-100">
                    <Star className={cn('size-4', i === 0 && 'fill-current')} />
                  </button>
                  <button type="button" aria-label="Remove photo" disabled={photos.remove.isPending} onClick={() => photos.remove.mutate(ph.id, { onError: (err) => toast.error(apiMessage(err)) })} className="text-white">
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
                className="flex size-20 flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border text-xs text-muted-foreground hover:bg-muted"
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
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="p-cat" className={LABEL}>Category</label>
            <select id="p-cat" className={cn(FIELD, 'mt-1.5 h-11')} value={categoryId} aria-invalid={!!errors.categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              {!categoryId && <option value="">Pick a category</option>}
              {options.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.parentName ? `${c.parentName} › ${c.name}` : c.name}
                </option>
              ))}
            </select>
            <FieldError messages={errors.categoryId} />
          </div>
          <div>
            <label htmlFor="p-storage" className={LABEL}>Storage</label>
            <select id="p-storage" className={cn(FIELD, 'mt-1.5 h-11')} value={storage} onChange={(e) => setStorage(e.target.value as StorageType)}>
              {STORAGE_TYPES.map((s) => (
                <option key={s} value={s}>{STORAGE_LABEL[s]}</option>
              ))}
            </select>
          </div>
        </div>

        {p.soldByWeight && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="p-weights" className={LABEL}>Weight choices (grams)</label>
              <input id="p-weights" className={cn(FIELD, 'mt-1.5 h-11')} placeholder="e.g. 500, 1000" value={weights} aria-invalid={!!errors.weightChoicesG} onChange={(e) => setWeights(e.target.value)} />
              <FieldError messages={errors.weightChoicesG} />
            </div>
            <div>
              <label htmlFor="p-min" className={LABEL}>Minimum weight (grams)</label>
              <input id="p-min" inputMode="numeric" className={cn(FIELD, 'mt-1.5 h-11')} placeholder="Optional" value={minWeight} aria-invalid={!!errors.minWeightG} onChange={(e) => setMinWeight(e.target.value.replace(/\D/g, ''))} />
              <FieldError messages={errors.minWeightG} />
            </div>
          </div>
        )}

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

        {p.branches.length > 0 && (
          <div>
            <p className={LABEL}>Online</p>
            <div className="mt-2 flex flex-wrap gap-4">
              {p.branches.map((b) => (
                <BranchSwitch key={b.branchId} product={p} branch={b} disabled={!canSwitch} />
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="mt-6 flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={update.isPending}>
          {update.isPending ? 'Saving…' : 'Save'}
        </Button>
      </div>
    </form>
  );
}
