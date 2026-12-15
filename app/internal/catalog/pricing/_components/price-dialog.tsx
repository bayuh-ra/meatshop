'use client';

// Edit one product's price at each visible branch. Sends the prices it showed; a 409 means someone changed one since.

import { useState } from 'react';
import { toast } from 'sonner';
import type { PriceBranch, PriceRow } from '@/types/pricing';
import { pesoPriceSchema } from '@/schema/pricing';
import { useRefreshPrices, useSetPrices } from '@/hooks/use-pricing';
import { FormDialog } from '@/components/forms/form-dialog';
import { LoadingButton } from '@/components/forms/loading-button';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { FIELD, LABEL, apiMessage } from '@/app/internal/catalog/_components/form-styles';
import { unitLabel } from './prices-tab';

/** Only what the pop-up shows, so Products can open it too. */
type PricedProduct = Pick<PriceRow, 'productId' | 'sku' | 'name' | 'unit'> & { prices: Record<string, { priceCents: number }> };
type Props = { isOpen: boolean; row: PricedProduct | null; branches: PriceBranch[]; onClose: () => void };

export function PriceDialog({ isOpen, row, branches, onClose }: Props) {
  return (
    <FormDialog isOpen={isOpen} title={row ? `Prices: ${row.name}` : 'Prices'} description="Price per branch, ₱0.01 to ₱1,000,000.00." onClose={onClose}>
      {row && <PriceForm key={row.productId} row={row} branches={branches} onClose={onClose} />}
    </FormDialog>
  );
}

const toPesos = (cents: number) => (cents / 100).toFixed(2);

function PriceForm({ row, branches, onClose }: Omit<Props, 'isOpen' | 'row'> & { row: PricedProduct }) {
  const editable = branches.filter((b) => row.prices[b.id]);
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(editable.map((b) => [b.id, toPesos(row.prices[b.id].priceCents)])),
  );
  const [same, setSame] = useState(false);
  const [all, setAll] = useState(editable[0] ? toPesos(row.prices[editable[0].id].priceCents) : '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const save = useSetPrices();
  const refresh = useRefreshPrices();

  if (!editable.length) {
    return <p className="text-sm text-muted-foreground">This product has no price at your branches yet. Import it from iBS first.</p>;
  }

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const next: Record<string, string> = {};
    const cents: Record<string, number> = {};
    for (const b of editable) {
      const r = pesoPriceSchema.safeParse(same ? all : values[b.id]);
      if (r.success) cents[b.id] = r.data;
      else next[same ? 'all' : b.id] = r.error.issues[0]?.message ?? 'Enter a price';
    }
    setErrors(next);
    if (Object.keys(next).length) return;

    const prices = editable.map((b) => ({ branchId: b.id, oldCents: row.prices[b.id].priceCents, newCents: cents[b.id] }));
    if (prices.every((p) => p.oldCents === p.newCents)) return onClose();
    save.mutate(
      { productId: row.productId, prices },
      {
        onSuccess: ({ changed }) => {
          toast.success(`${changed} ${changed === 1 ? 'price' : 'prices'} saved`);
          onClose();
        },
        onError: (err) => {
          setFormError(apiMessage(err));
          if (err instanceof ApiError && err.code === 'PRICE_CHANGED') void refresh();
        },
      },
    );
  };

  const field = (id: string, label: string, value: string, onChange: (v: string) => void) => (
    <label key={id} className="block">
      <span className={LABEL}>{label}</span>
      <div className="mt-1 flex items-center gap-2">
        <span className="text-sm text-muted-foreground">₱</span>
        <input
          inputMode="decimal"
          aria-label={`Price at ${label}`}
          aria-invalid={errors[id] ? true : undefined}
          className={cn(FIELD, 'h-10')}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <span className="text-sm whitespace-nowrap text-muted-foreground">/{unitLabel(row.unit)}</span>
      </div>
      {errors[id] && <p className="mt-1 text-sm text-destructive">{errors[id]}</p>}
    </label>
  );

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <p className="text-sm text-muted-foreground">{row.sku}</p>
      {editable.length > 1 && (
        <label className="flex items-center gap-2 text-sm text-foreground">
          <input type="checkbox" role="switch" className="size-4 accent-primary" checked={same} onChange={(e) => setSame(e.target.checked)} />
          Same price for all branches
        </label>
      )}
      {same
        ? field('all', 'All branches', all, setAll)
        : editable.map((b) => field(b.id, b.name, values[b.id], (v) => setValues((s) => ({ ...s, [b.id]: v }))))}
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
          Save prices
        </LoadingButton>
      </div>
    </form>
  );
}
