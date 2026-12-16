'use client';

// One product being received: a table row on wide screens, a card on smaller ones.

import { CalendarPlus, Trash2 } from 'lucide-react';
import type { StockRow } from '@/types/inventory';
import { lineTotalCents, type ReceiveLine } from '@/lib/receive-lines';
import { ProductThumb } from '@/components/product-thumb';
import { Button } from '@/components/ui/button';
import { FIELD, peso } from '@/app/internal/catalog/_components/form-styles';
import { cn } from '@/lib/utils';

/** Shared by the rows and the heading above them. */
export const LINE_COLUMNS =
  'xl:grid-cols-[minmax(13rem,2.2fr)_minmax(7rem,1fr)_minmax(8rem,1fr)_10.5rem_minmax(7rem,1fr)_minmax(6rem,0.8fr)_2.75rem]';

type FieldKey = 'quantity' | 'unitCost' | 'expiryDate' | 'batchCode';

type Props = {
  line: ReceiveLine;
  product: StockRow | undefined;
  /** Error text by field name. */
  errors: Partial<Record<FieldKey | 'branchProductId', string>>;
  minExpiry: string;
  isFresh: boolean;
  onChange: (patch: Partial<ReceiveLine>) => void;
  onAddBatch: () => void;
  onRemove: () => void;
};

export function ReceiveLineRow({ line, product, errors, minExpiry, isFresh, onChange, onAddBatch, onRemove }: Props) {
  const name = product?.name ?? 'Product no longer at this branch';
  const unit = product?.unit ?? 'piece';
  const total = lineTotalCents(line, unit);

  const field = (key: FieldKey, label: string, props: React.ComponentProps<'input'>, before?: string, after?: string) => (
    <label className="block min-w-0">
      <span className="mb-1 block text-sm font-semibold text-foreground xl:sr-only">
        {label}
        {key !== 'batchCode' && ' *'}
      </span>
      <span className="relative block">
        {before && (
          <span className="absolute inset-y-0 left-3 flex items-center text-muted-foreground" aria-hidden>
            {before}
          </span>
        )}
        <input
          aria-label={label}
          aria-invalid={errors[key] ? true : undefined}
          className={cn(FIELD, 'h-11 scroll-mb-36', before && 'pl-7', after && 'pr-14', key !== 'batchCode' && !line[key] && 'border-brand-gold')}
          value={line[key]}
          onChange={(e) => onChange({ [key]: e.target.value })}
          {...props}
        />
        {after && (
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground" aria-hidden>
            {after}
          </span>
        )}
      </span>
      {errors[key] && <span className="mt-1 block text-sm text-destructive">{errors[key]}</span>}
    </label>
  );

  return (
    <li
      data-line={line.key}
      aria-label={name}
      className={cn('relative grid grid-cols-2 gap-3 border-t border-border p-4 sm:grid-cols-4 xl:items-start', LINE_COLUMNS, isFresh && 'bg-brand-gold/10')}
    >
      <div className="col-span-full flex min-w-0 items-center gap-3 pr-12 xl:col-span-1 xl:pr-0">
        <ProductThumb url={product?.photoUrl} />
        <div className="min-w-0">
          <p className="font-semibold text-foreground">{name}</p>
          <p className="truncate text-xs text-muted-foreground">{product?.sku}</p>
          <button type="button" className="inline-flex items-center gap-1 py-1 text-xs font-semibold text-primary hover:underline" onClick={onAddBatch}>
            <CalendarPlus className="size-3.5" aria-hidden /> Another expiry date
          </button>
          {errors.branchProductId && <p className="text-sm text-destructive">{errors.branchProductId}</p>}
        </div>
      </div>
      {field('quantity', 'Quantity', { inputMode: 'decimal', placeholder: '0' }, undefined, unit)}
      {field('unitCost', 'Unit cost', { inputMode: 'decimal', placeholder: '0.00' }, '₱')}
      {field('expiryDate', 'Expiry date', { type: 'date', min: minExpiry })}
      {field('batchCode', 'Batch code', { maxLength: 60, placeholder: 'Optional' })}
      <p className="col-span-full flex items-center justify-between text-sm xl:col-span-1 xl:h-11 xl:justify-end xl:text-[15px]">
        <span className="text-muted-foreground xl:sr-only">Line total</span>
        <span className="font-bold tabular-nums text-foreground">{total === null ? '—' : peso(total)}</span>
      </p>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="absolute top-3 right-2 size-11 text-muted-foreground xl:static"
        aria-label={`Remove ${name}`}
        onClick={onRemove}
      >
        <Trash2 />
      </Button>
    </li>
  );
}
