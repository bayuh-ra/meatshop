'use client';

// Adjust stock (add as a new batch with an expiry date, or remove earliest-expiry first) and set the reorder point.
// Quantities are typed in the product's unit: kg with up to 3 decimals, otherwise whole numbers.

import { useState } from 'react';
import { toast } from 'sonner';
import type { AdjustReason, StockRow } from '@/types/inventory';
import { formatQty, toBaseUnits } from '@/schema/inventory';
import { useAdjustStock, useRefreshInventory, useSetReorderPoint } from '@/hooks/use-inventory';
import { FormDialog } from '@/components/forms/form-dialog';
import { LoadingButton } from '@/components/forms/loading-button';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { FIELD, LABEL, apiMessage } from '@/app/internal/catalog/_components/form-styles';

const unitHint = (row: StockRow) => (row.unit === 'kg' ? 'kg' : `${row.unit}s`);

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className={LABEL}>{label}</span>
      <div className="mt-1">{children}</div>
      {error && <p className="mt-1 text-sm text-destructive">{error}</p>}
    </label>
  );
}

type DialogProps = { isOpen: boolean; row: StockRow | null; onClose: () => void };

export function AdjustDialog({ isOpen, row, today, onClose }: DialogProps & { today: string }) {
  return (
    <FormDialog isOpen={isOpen} title={row ? `Adjust: ${row.name}` : 'Adjust stock'} onClose={onClose}>
      {row && <AdjustForm key={row.branchProductId} row={row} today={today} onClose={onClose} />}
    </FormDialog>
  );
}

function AdjustForm({ row, today, onClose }: { row: StockRow; today: string; onClose: () => void }) {
  const [direction, setDirection] = useState<'add' | 'remove'>('add');
  const [quantity, setQuantity] = useState('');
  const [reasonType, setReasonType] = useState<AdjustReason>('adjustment');
  const [expiryDate, setExpiryDate] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const save = useAdjustStock();
  const refresh = useRefreshInventory();

  const pick = (d: 'add' | 'remove') => {
    setDirection(d);
    if (d === 'add') setReasonType('adjustment');
  };

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    const next: Record<string, string> = {};
    try {
      toBaseUnits(row.unit, quantity);
    } catch (err) {
      next.quantity = (err as Error).message;
    }
    if (direction === 'add' && !expiryDate) next.expiryDate = 'Enter the expiry date';
    else if (direction === 'add' && expiryDate < today) next.expiryDate = 'This date has passed';
    if (!note.trim()) next.note = 'Enter a note';
    setErrors(next);
    if (Object.keys(next).length) return;

    save.mutate(
      { branchProductId: row.branchProductId, direction, quantity: quantity.trim(), reasonType, note: note.trim(), ...(direction === 'add' ? { expiryDate } : {}) },
      {
        onSuccess: () => {
          toast.success(direction === 'add' ? 'Stock added' : 'Stock removed');
          onClose();
        },
        onError: (err) => {
          if (err instanceof ApiError && err.fields) {
            setErrors(Object.fromEntries(Object.entries(err.fields).map(([k, v]) => [k, v[0] ?? 'Check this field'])));
          }
          setFormError(apiMessage(err));
          if (err instanceof ApiError && err.code === 'NOT_ENOUGH_STOCK') void refresh();
        },
      },
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <p className="text-sm text-muted-foreground">
        {row.sku} · on hand {formatQty(row.unit, row.onHand)}
      </p>
      <div className="flex gap-2" role="group" aria-label="Add or remove">
        {(['add', 'remove'] as const).map((d) => (
          <Button key={d} type="button" variant={direction === d ? 'default' : 'outline'} aria-pressed={direction === d} onClick={() => pick(d)}>
            {d === 'add' ? 'Add stock' : 'Remove stock'}
          </Button>
        ))}
      </div>
      <Field label={`Quantity (${unitHint(row)}) *`} error={errors.quantity}>
        <input
          inputMode="decimal"
          aria-label="Quantity"
          aria-invalid={errors.quantity ? true : undefined}
          className={cn(FIELD, 'h-10')}
          value={quantity}
          placeholder={row.unit === 'kg' ? 'e.g. 1.250' : 'e.g. 3'}
          onChange={(e) => setQuantity(e.target.value)}
        />
      </Field>
      <Field label="Reason *" error={errors.reasonType}>
        <select aria-label="Reason" className={cn(FIELD, 'h-10')} value={reasonType} onChange={(e) => setReasonType(e.target.value as AdjustReason)}>
          <option value="adjustment">Adjustment</option>
          {direction === 'remove' && <option value="wastage">Wastage</option>}
        </select>
      </Field>
      {direction === 'add' && (
        <Field label="Expiry date *" error={errors.expiryDate}>
          <input
            type="date"
            aria-label="Expiry date"
            aria-invalid={errors.expiryDate ? true : undefined}
            className={cn(FIELD, 'h-10')}
            min={today}
            value={expiryDate}
            onChange={(e) => setExpiryDate(e.target.value)}
          />
        </Field>
      )}
      <Field label="Note *" error={errors.note}>
        <textarea
          aria-label="Note"
          aria-invalid={errors.note ? true : undefined}
          className={cn(FIELD, 'min-h-20 py-2')}
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </Field>
      {direction === 'remove' && <p className="text-xs text-muted-foreground">Stock is taken from the batch that expires first.</p>}
      {formError && (
        <p role="alert" className="text-sm text-destructive">
          {formError}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <LoadingButton type="submit" isLoading={save.isPending} loadingText="Saving…">
          Save
        </LoadingButton>
      </div>
    </form>
  );
}

export function ReorderDialog({ isOpen, row, onClose }: DialogProps) {
  return (
    <FormDialog isOpen={isOpen} title={row ? `Reorder point: ${row.name}` : 'Reorder point'} description="Stock at or below this shows as Low. 0 = none." onClose={onClose}>
      {row && <ReorderForm key={row.branchProductId} row={row} onClose={onClose} />}
    </FormDialog>
  );
}

const typedValue = (row: StockRow) => (row.unit === 'kg' ? String(row.reorderPoint / 1000) : String(row.reorderPoint));

function ReorderForm({ row, onClose }: { row: StockRow; onClose: () => void }) {
  const [value, setValue] = useState(typedValue(row));
  const [error, setError] = useState('');
  const save = useSetReorderPoint();

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const v = value.trim();
    if (!/^0+(\.0+)?$/.test(v)) {
      try {
        toBaseUnits(row.unit, v);
      } catch (err) {
        return setError((err as Error).message);
      }
    }
    setError('');
    save.mutate(
      { branchProductId: row.branchProductId, reorderPoint: v },
      {
        onSuccess: () => {
          toast.success('Reorder point saved');
          onClose();
        },
        onError: (err) => setError(apiMessage(err)),
      },
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <Field label={`Reorder point (${unitHint(row)})`} error={error}>
        <input
          inputMode="decimal"
          aria-label="Reorder point"
          aria-invalid={error ? true : undefined}
          className={cn(FIELD, 'h-10')}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </Field>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <LoadingButton type="submit" isLoading={save.isPending} loadingText="Saving…">
          Save
        </LoadingButton>
      </div>
    </form>
  );
}
