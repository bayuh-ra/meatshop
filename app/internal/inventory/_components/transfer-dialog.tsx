'use client';

// "Send stock" (this branch sends; stock leaves at once by earliest expiry) and "Request stock" (this branch asks
// another branch, which dispatches or declines). Lines: product and quantity in the product's unit.

import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { StockRow, TransferBranch } from '@/types/inventory';
import { formatQty, toBaseUnits } from '@/schema/inventory';
import { useCreateTransfer, useStockLevels } from '@/hooks/use-inventory';
import { FormDialog } from '@/components/forms/form-dialog';
import { LoadingButton } from '@/components/forms/loading-button';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { FIELD, LABEL, apiMessage } from '@/app/internal/catalog/_components/form-styles';

export type TransferMode = 'send' | 'request';
type Line = { productId: string; quantity: string };
const emptyLine = (): Line => ({ productId: '', quantity: '' });

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className={LABEL}>{label}</span>
      <div className="mt-1">{children}</div>
      {error && <p className="mt-1 text-sm text-destructive">{error}</p>}
    </label>
  );
}

type Props = { mode: TransferMode | null; branchId: string; branches: TransferBranch[]; onClose: () => void };

export function TransferDialog({ mode, branchId, branches, onClose }: Props) {
  return (
    <FormDialog isOpen={mode !== null} title={mode === 'request' ? 'Request stock' : 'Send stock'} onClose={onClose} className="sm:max-w-2xl">
      {mode && <TransferForm key={mode} mode={mode} branchId={branchId} branches={branches} onClose={onClose} />}
    </FormDialog>
  );
}

function TransferForm({ mode, branchId, branches, onClose }: { mode: TransferMode; branchId: string; branches: TransferBranch[]; onClose: () => void }) {
  const { data: products = [] } = useStockLevels(branchId);
  const [otherId, setOtherId] = useState('');
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<Line[]>([emptyLine()]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const save = useCreateTransfer();
  const byProduct = new Map<string, StockRow>(products.map((p) => [p.productId, p]));
  const others = branches.filter((b) => b.id !== branchId);
  const send = mode === 'send';

  const setLine = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    const next: Record<string, string> = {};
    if (!otherId) next.toBranchId = 'Pick a branch';
    const seen = new Set<string>();
    lines.forEach((l, i) => {
      const p = byProduct.get(l.productId);
      if (!p) next[`lines.${i}.productId`] = 'Pick a product';
      else if (seen.has(l.productId)) next[`lines.${i}.productId`] = 'This product is already on the list';
      else {
        seen.add(l.productId);
        try {
          const qty = toBaseUnits(p.unit, l.quantity);
          if (send && qty > p.onHand) next[`lines.${i}.quantity`] = `Only ${formatQty(p.unit, p.onHand)} left`;
        } catch (err) {
          next[`lines.${i}.quantity`] = (err as Error).message;
        }
      }
    });
    setErrors(next);
    if (Object.keys(next).length) return;

    save.mutate(
      {
        mode,
        fromBranchId: send ? branchId : otherId,
        toBranchId: send ? otherId : branchId,
        ...(note.trim() ? { note: note.trim() } : {}),
        lines: lines.map((l) => ({ productId: l.productId, quantity: l.quantity.trim() })),
      },
      {
        onSuccess: ({ number }) => {
          toast.success(send ? `Sent as ${number}` : `Requested as ${number}`);
          onClose();
        },
        onError: (err) => {
          if (err instanceof ApiError && err.fields) {
            // The other branch is "toBranchId" on a send and "fromBranchId" on a request; both show on the branch field.
            const fields = Object.entries(err.fields).map(([k, v]) => [k === 'fromBranchId' ? 'toBranchId' : k, v[0] ?? 'Check this field']);
            setErrors(Object.fromEntries(fields));
          }
          setFormError(apiMessage(err));
        },
      },
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <p className="text-sm text-muted-foreground">
        {send
          ? 'Stock leaves this branch now, earliest expiry first. The other branch confirms when it arrives.'
          : 'The other branch dispatches or declines the request. Stock moves only when they dispatch it.'}
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={send ? 'Send to *' : 'Request from *'} error={errors.toBranchId}>
          <select aria-label={send ? 'Send to' : 'Request from'} className={cn(FIELD, 'h-10')} value={otherId} onChange={(e) => setOtherId(e.target.value)}>
            <option value="">Pick a branch</option>
            {others.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Note" error={errors.note}>
          <input aria-label="Note" className={cn(FIELD, 'h-10')} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>

      <div className="space-y-3">
        <p className={LABEL}>Products *</p>
        {errors.lines && <p className="text-sm text-destructive">{errors.lines}</p>}
        {lines.map((l, i) => {
          const p = byProduct.get(l.productId);
          return (
            <fieldset key={i} aria-label={`Line ${i + 1}`} className="grid gap-3 rounded-xl border border-border p-3 sm:grid-cols-6">
              <div className="sm:col-span-3">
                <Field label="Product" error={errors[`lines.${i}.productId`]}>
                  <select aria-label="Product" className={cn(FIELD, 'h-10')} value={l.productId} onChange={(e) => setLine(i, { productId: e.target.value })}>
                    <option value="">Pick a product</option>
                    {products.map((x) => (
                      <option key={x.productId} value={x.productId}>
                        {x.name} ({x.sku}){send ? ` · ${formatQty(x.unit, x.onHand)} on hand` : ''}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field label={`Quantity (${p ? (p.unit === 'kg' ? 'kg' : `${p.unit}s`) : 'unit'}) *`} error={errors[`lines.${i}.quantity`]}>
                  <input inputMode="decimal" aria-label="Quantity" className={cn(FIELD, 'h-10')} value={l.quantity} placeholder={p?.unit === 'kg' ? 'e.g. 1.5' : 'e.g. 10'} onChange={(e) => setLine(i, { quantity: e.target.value })} />
                </Field>
              </div>
              <div className="flex items-end justify-end">
                <Button type="button" variant="outline" size="sm" aria-label={`Remove line ${i + 1}`} disabled={lines.length === 1} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>
                  <Trash2 />
                </Button>
              </div>
            </fieldset>
          );
        })}
        <Button type="button" variant="outline" size="sm" onClick={() => setLines((ls) => [...ls, emptyLine()])}>
          <Plus /> Add product
        </Button>
      </div>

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
          {send ? 'Send' : 'Request'}
        </LoadingButton>
      </div>
    </form>
  );
}
