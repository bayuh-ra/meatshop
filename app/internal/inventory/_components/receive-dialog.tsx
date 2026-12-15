'use client';

// "Receive stock": supplier (optional), the supplier's receipt number, when it arrived, and one or more lines
// (product, quantity, unit cost, expiry date, optional batch code). Saving posts it straight to stock.
// Quantity is typed in the product's unit (kg up to 3 decimals, else whole numbers); cost is ₱ per kg or per piece.

import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { ReceivingSupplier, StockRow } from '@/types/inventory';
import { toBaseUnits, toCents } from '@/schema/inventory';
import { useReceiveStock, useStockLevels } from '@/hooks/use-inventory';
import { FormDialog } from '@/components/forms/form-dialog';
import { LoadingButton } from '@/components/forms/loading-button';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { FIELD, LABEL, apiMessage } from '@/app/internal/catalog/_components/form-styles';

type Line = { branchProductId: string; quantity: string; unitCost: string; expiryDate: string; batchCode: string };
const emptyLine = (): Line => ({ branchProductId: '', quantity: '', unitCost: '', expiryDate: '', batchCode: '' });

/** Now in Manila as the value of a datetime-local input ('YYYY-MM-DDTHH:mm'). */
function manilaNowInput(): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className={LABEL}>{label}</span>
      <div className="mt-1">{children}</div>
      {error && <p className="mt-1 text-sm text-destructive">{error}</p>}
    </label>
  );
}

type Props = { isOpen: boolean; branchId: string; suppliers: ReceivingSupplier[]; today: string; onClose: () => void };

export function ReceiveDialog({ isOpen, branchId, suppliers, today, onClose }: Props) {
  return (
    <FormDialog isOpen={isOpen} title="Receive stock" onClose={onClose} className="sm:max-w-3xl">
      <ReceiveForm branchId={branchId} suppliers={suppliers} today={today} onClose={onClose} />
    </FormDialog>
  );
}

function ReceiveForm({ branchId, suppliers, today, onClose }: Omit<Props, 'isOpen'>) {
  const { data: products = [] } = useStockLevels(branchId);
  const [supplierId, setSupplierId] = useState('');
  const [receiptNo, setReceiptNo] = useState('');
  const [receivedAt, setReceivedAt] = useState(manilaNowInput);
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<Line[]>([emptyLine()]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const save = useReceiveStock();
  const byId = new Map<string, StockRow>(products.map((p) => [p.branchProductId, p]));

  const setLine = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    const next: Record<string, string> = {};
    if (!receiptNo.trim()) next.receiptNo = "Enter the supplier's receipt number";
    if (!receivedAt) next.receivedAt = 'Enter the date and time received';
    lines.forEach((l, i) => {
      const p = byId.get(l.branchProductId);
      if (!p) next[`lines.${i}.branchProductId`] = 'Pick a product';
      else {
        try {
          toBaseUnits(p.unit, l.quantity);
        } catch (err) {
          next[`lines.${i}.quantity`] = (err as Error).message;
        }
      }
      try {
        toCents(l.unitCost);
      } catch (err) {
        next[`lines.${i}.unitCost`] = (err as Error).message;
      }
      if (!l.expiryDate) next[`lines.${i}.expiryDate`] = 'Enter the expiry date';
      else if (receivedAt && l.expiryDate < receivedAt.slice(0, 10)) next[`lines.${i}.expiryDate`] = 'Expiry date is in the past';
    });
    setErrors(next);
    if (Object.keys(next).length) return;

    save.mutate(
      {
        branchId,
        ...(supplierId ? { supplierId } : {}),
        receiptNo: receiptNo.trim(),
        receivedAt: new Date(`${receivedAt}:00+08:00`).toISOString(),
        ...(note.trim() ? { note: note.trim() } : {}),
        lines: lines.map((l) => ({
          branchProductId: l.branchProductId,
          quantity: l.quantity.trim(),
          unitCost: l.unitCost.trim(),
          expiryDate: l.expiryDate,
          ...(l.batchCode.trim() ? { batchCode: l.batchCode.trim() } : {}),
        })),
      },
      {
        onSuccess: ({ number }) => {
          toast.success(`Received as ${number}`);
          onClose();
        },
        onError: (err) => {
          if (err instanceof ApiError && err.fields) setErrors(Object.fromEntries(Object.entries(err.fields).map(([k, v]) => [k, v[0] ?? 'Check this field'])));
          setFormError(apiMessage(err));
        },
      },
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Supplier" error={errors.supplierId}>
          <select aria-label="Supplier" className={cn(FIELD, 'h-10')} value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
            <option value="">No supplier</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Supplier's receipt no. *" error={errors.receiptNo}>
          <input aria-label="Receipt number" aria-invalid={errors.receiptNo ? true : undefined} className={cn(FIELD, 'h-10')} maxLength={60} value={receiptNo} onChange={(e) => setReceiptNo(e.target.value)} />
        </Field>
        <Field label="Received at *" error={errors.receivedAt}>
          <input type="datetime-local" aria-label="Received at" className={cn(FIELD, 'h-10')} value={receivedAt} onChange={(e) => setReceivedAt(e.target.value)} />
        </Field>
        <Field label="Note" error={errors.note}>
          <input aria-label="Note" className={cn(FIELD, 'h-10')} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>

      <div className="space-y-3">
        <p className={LABEL}>Lines *</p>
        {errors.lines && <p className="text-sm text-destructive">{errors.lines}</p>}
        {lines.map((l, i) => {
          const p = byId.get(l.branchProductId);
          const unit = p?.unit ?? 'piece';
          return (
            <fieldset key={i} aria-label={`Line ${i + 1}`} className="grid gap-3 rounded-xl border border-border p-3 sm:grid-cols-6">
              <div className="sm:col-span-6">
                <Field label="Product" error={errors[`lines.${i}.branchProductId`]}>
                  <select aria-label="Product" className={cn(FIELD, 'h-10')} value={l.branchProductId} onChange={(e) => setLine(i, { branchProductId: e.target.value })}>
                    <option value="">Pick a product</option>
                    {products.map((x) => (
                      <option key={x.branchProductId} value={x.branchProductId}>
                        {x.name} ({x.sku})
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field label={`Quantity (${p ? (p.unit === 'kg' ? 'kg' : `${p.unit}s`) : 'unit'}) *`} error={errors[`lines.${i}.quantity`]}>
                  <input inputMode="decimal" aria-label="Quantity" className={cn(FIELD, 'h-10')} value={l.quantity} placeholder={p?.unit === 'kg' ? 'e.g. 12.5' : 'e.g. 24'} onChange={(e) => setLine(i, { quantity: e.target.value })} />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field label={`Unit cost (₱ per ${unit}) *`} error={errors[`lines.${i}.unitCost`]}>
                  <input inputMode="decimal" aria-label="Unit cost" className={cn(FIELD, 'h-10')} value={l.unitCost} placeholder="e.g. 280.50" onChange={(e) => setLine(i, { unitCost: e.target.value })} />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field label="Expiry date *" error={errors[`lines.${i}.expiryDate`]}>
                  <input type="date" aria-label="Expiry date" className={cn(FIELD, 'h-10')} min={receivedAt ? receivedAt.slice(0, 10) : today} value={l.expiryDate} onChange={(e) => setLine(i, { expiryDate: e.target.value })} />
                </Field>
              </div>
              <div className="sm:col-span-5">
                <Field label="Batch code" error={errors[`lines.${i}.batchCode`]}>
                  <input aria-label="Batch code" className={cn(FIELD, 'h-10')} maxLength={60} value={l.batchCode} onChange={(e) => setLine(i, { batchCode: e.target.value })} />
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
          <Plus /> Add line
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
          Receive
        </LoadingButton>
      </div>
    </form>
  );
}
