'use client';

// Receive stock: delivery details, one scan-or-search box, and a line per product. Saving posts it straight to stock.

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import type { InventoryBranch, ReceivingSupplier, StockRow } from '@/types/inventory';
import { addBatch, addProduct, lineErrors, lineTotalCents, type ReceiveLine } from '@/lib/receive-lines';
import { useReceiveStock, useStockLevels } from '@/hooks/use-inventory';
import { useWarnBeforeLeaving } from '@/hooks/use-warn-before-leaving';
import { LoadingButton } from '@/components/forms/loading-button';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { CARD, FIELD, apiMessage, peso } from '@/app/internal/catalog/_components/form-styles';
import { useApprovalLimit } from '@/hooks/use-approval-limit';
import { limitPeso, needsApproval, receiveRule } from '@/lib/receiving-approval';
import { inventoryHref } from '@/app/internal/inventory/_components/branch-picker';
import { Field } from '@/app/internal/inventory/_components/field';
import { ProductScanBox, type ScanMessage } from '@/app/internal/inventory/_components/product-scan-box';
import { LINE_COLUMNS, ReceiveLineRow } from './receive-line-row';

/** Same limit as receiveSchema. */
const MAX_LINES = 100;
const TOO_MANY: ScanMessage = { text: `One delivery can hold ${MAX_LINES} lines. Receive these first.`, isError: true };

/** Now in Manila (UTC+8) as the value of a datetime-local input ('YYYY-MM-DDTHH:mm'). */
const manilaNowInput = () => new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 16);

type Props = { branch: InventoryBranch; products: StockRow[]; suppliers: ReceivingSupplier[] };

export function ReceiveForm({ branch, products: initial, suppliers }: Props) {
  const router = useRouter();
  const { data: products = [] } = useStockLevels(branch.id, { branchId: branch.id, rows: initial });
  const [supplierId, setSupplierId] = useState('');
  const [receiptNo, setReceiptNo] = useState('');
  const [receivedAt, setReceivedAt] = useState(manilaNowInput);
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<ReceiveLine[]>([]);
  const [freshKey, setFreshKey] = useState<number | null>(null);
  const [message, setMessage] = useState<ScanMessage>({ text: 'Scan a barcode, or type a product name or code.' });
  /** 'receiptNo', or '<line key>.<field>' for a line. */
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [isSaved, setIsSaved] = useState(false);
  const save = useReceiveStock();
  const formRef = useRef<HTMLFormElement>(null);
  const scanRef = useRef<HTMLInputElement>(null);

  const back = inventoryHref('receiving', branch.id);
  const byId = new Map(products.map((p) => [p.branchProductId, p]));
  const unitOf = (l: ReceiveLine) => byId.get(l.branchProductId)?.unit ?? 'piece';
  const receivedDay = receivedAt.slice(0, 10);
  const todo = lines.filter((l) => Object.keys(lineErrors(l, unitOf(l), receivedDay)).length > 0).length;
  const totalCents = lines.reduce((sum, l) => sum + (lineTotalCents(l, unitOf(l)) ?? 0), 0);
  const { data: limitCents } = useApprovalLimit();
  // The server decides again on save; this only sets the words.
  const willWait = limitCents !== undefined && needsApproval(totalCents, limitCents);

  useWarnBeforeLeaving(!isSaved && (lines.length > 0 || !!receiptNo || !!note), 'This delivery is not saved yet.');

  const clearErrors = (...keys: string[]) => setErrors((cur) => Object.fromEntries(Object.entries(cur).filter(([k]) => !keys.includes(k))));
  // Waits for the new line or the error to be on the page.
  const focusLater = (selector: string) => setTimeout(() => formRef.current?.querySelector<HTMLElement>(selector)?.focus(), 0);

  function handleAdd(p: StockRow, how: 'scan' | 'search') {
    const r = addProduct(lines, p);
    if (r.lines.length > MAX_LINES) return setMessage(TOO_MANY);
    setLines(r.lines);
    setFreshKey(r.key);
    clearErrors(`${r.key}.quantity`);
    const quantity = r.lines.find((l) => l.key === r.key)?.quantity;
    setMessage({
      text: !r.isRepeat
        ? `${p.name} added.`
        : p.unit === 'kg'
          ? `${p.name} is already on the list. Update its weight.`
          : `${p.name}: quantity is now ${quantity}.`,
    });
    // Counted items stay in the box for the next scan; a weight has to be typed.
    if (how === 'search' || p.unit === 'kg') focusLater(`[data-line="${r.key}"] input`);
  }

  function handleAddBatch(line: ReceiveLine) {
    if (lines.length >= MAX_LINES) return setMessage(TOO_MANY);
    const r = addBatch(lines, line);
    setLines(r.lines);
    setFreshKey(r.key);
    focusLater(`[data-line="${r.key}"] input`);
  }

  function handleChange(key: number, patch: Partial<ReceiveLine>) {
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
    clearErrors(...Object.keys(patch).map((f) => `${key}.${f}`));
  }

  function handleRemove(line: ReceiveLine) {
    setLines((ls) => ls.filter((l) => l.key !== line.key));
    setMessage({ text: `${byId.get(line.branchProductId)?.name ?? 'Line'} removed.` });
    scanRef.current?.focus();
  }

  // Enter moves to the next box and never saves by accident (a scanner presses Enter too).
  function handleKeyDown(e: React.KeyboardEvent) {
    const input = e.target as HTMLElement;
    if (e.key !== 'Enter' || input.tagName !== 'INPUT' || e.defaultPrevented) return;
    e.preventDefault();
    const inputs = [...(input.closest('[data-line]')?.querySelectorAll('input') ?? [])];
    (inputs[inputs.indexOf(input as HTMLInputElement) + 1] ?? scanRef.current)?.focus();
  }

  function showErrors(next: Record<string, string>) {
    setErrors(next);
    focusLater('[aria-invalid="true"]');
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    const next: Record<string, string> = {};
    if (!supplierId) next.supplierId = 'Pick a supplier';
    if (!receiptNo.trim()) next.receiptNo = "Enter the supplier's receipt number";
    if (!receivedAt) next.receivedAt = 'Enter the date and time received';
    for (const l of lines) {
      for (const [field, text] of Object.entries(lineErrors(l, unitOf(l), receivedDay))) next[`${l.key}.${field}`] = text;
    }
    if (Object.keys(next).length) return showErrors(next);
    setErrors({});
    if (!lines.length) {
      setMessage({ text: 'Add at least one product.', isError: true });
      scanRef.current?.focus();
      return;
    }

    save.mutate(
      {
        branchId: branch.id,
        supplierId,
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
        onSuccess: ({ number, status }) => {
          setIsSaved(true);
          if (status === 'awaiting_approval')
            toast.success(`Saved as ${number}. Waiting for approval because it is over ${limitPeso(limitCents ?? 0)}.`);
          else toast.success(`Received as ${number}`);
          router.replace(back);
        },
        onError: (err) => {
          setFormError(apiMessage(err));
          if (!(err instanceof ApiError) || !err.fields) return;
          // The API names lines by position ("lines.0.quantity"); the form names them by key.
          const byKey = (name: string) => name.replace(/^lines\.(\d+)\./, (_, i) => `${lines[Number(i)]?.key}.`);
          showErrors(Object.fromEntries(Object.entries(err.fields).map(([k, v]) => [byKey(k), v[0] ?? 'Check this field'])));
        },
      },
    );
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} onKeyDown={handleKeyDown} noValidate aria-label="Receive stock" className="min-w-0">
      <PageHeader eyebrow={branch.name} title="Receive stock" description="Fields marked * are required." />

      <section aria-label="Delivery details" className={cn(CARD, 'mb-4 grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4')}>
        <Field label="Supplier *" error={errors.supplierId}>
          <select
            aria-label="Supplier"
            aria-invalid={errors.supplierId ? true : undefined}
            className={cn(FIELD, 'h-11')}
            value={supplierId}
            onChange={(e) => {
              setSupplierId(e.target.value);
              clearErrors('supplierId');
            }}
          >
            <option value="">Pick a supplier</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Supplier's receipt no. *" error={errors.receiptNo}>
          <input
            aria-label="Receipt number"
            aria-invalid={errors.receiptNo ? true : undefined}
            className={cn(FIELD, 'h-11')}
            maxLength={60}
            value={receiptNo}
            onChange={(e) => {
              setReceiptNo(e.target.value);
              clearErrors('receiptNo');
            }}
          />
        </Field>
        <Field label="Received at *" error={errors.receivedAt}>
          <input
            type="datetime-local"
            aria-label="Received at"
            aria-invalid={errors.receivedAt ? true : undefined}
            className={cn(FIELD, 'h-11')}
            value={receivedAt}
            onChange={(e) => {
              setReceivedAt(e.target.value);
              clearErrors('receivedAt');
            }}
          />
        </Field>
        <Field label="Note" error={errors.note}>
          <input
            aria-label="Note"
            className={cn(FIELD, 'h-11')}
            maxLength={500}
            placeholder="Optional"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
      </section>

      <ProductScanBox inputRef={scanRef} products={products} message={message} onMessage={setMessage} onAdd={handleAdd} />

      <section aria-label="Products received" className="mt-3 overflow-hidden rounded-xl border border-border bg-card shadow-sm">
        {lines.length === 0 ? (
          <p className="px-4 py-10 text-center text-muted-foreground">No products yet. Scan a barcode or search to add the first one.</p>
        ) : (
          <>
            <div
              aria-hidden
              className={cn('hidden gap-3 bg-muted px-4 py-2.5 text-sm font-semibold text-muted-foreground xl:grid', LINE_COLUMNS)}
            >
              <span>Product</span>
              <span>Quantity *</span>
              <span>Unit cost *</span>
              <span>Expiry date *</span>
              <span>Batch code</span>
              <span className="text-right">Total</span>
              <span />
            </div>
            <ul>
              {lines.map((l) => (
                <ReceiveLineRow
                  key={l.key}
                  line={l}
                  product={byId.get(l.branchProductId)}
                  errors={{
                    branchProductId: errors[`${l.key}.branchProductId`],
                    quantity: errors[`${l.key}.quantity`],
                    unitCost: errors[`${l.key}.unitCost`],
                    expiryDate: errors[`${l.key}.expiryDate`],
                    batchCode: errors[`${l.key}.batchCode`],
                  }}
                  minExpiry={receivedDay}
                  isFresh={l.key === freshKey}
                  onChange={(patch) => handleChange(l.key, patch)}
                  onAddBatch={() => handleAddBatch(l)}
                  onRemove={() => handleRemove(l)}
                />
              ))}
            </ul>
          </>
        )}
      </section>

      <div className="sticky bottom-3 mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3 shadow-lg sm:px-4">
        <div className="min-w-0 flex-[1_1_12rem]">
          <p className="text-lg font-bold text-foreground">
            {peso(totalCents)}{' '}
            <span className="text-sm font-medium text-muted-foreground">
              · {lines.length} {lines.length === 1 ? 'line' : 'lines'}
            </span>
          </p>
          {formError ? (
            <p role="alert" className="text-sm text-destructive">
              {formError}
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              {lines.length === 0
                ? 'Add at least one product'
                : todo > 0
                  ? `${todo} still ${todo === 1 ? 'needs' : 'need'} details`
                  : 'All lines are filled in'}
            </p>
          )}
          {limitCents !== undefined && (
            <p className={willWait ? 'text-sm font-medium text-brand-ink' : 'text-sm text-muted-foreground'}>
              {receiveRule(totalCents, limitCents)}
            </p>
          )}
        </div>
        <Button asChild variant="outline" className="h-11 px-5">
          <Link href={back}>Cancel</Link>
        </Button>
        <LoadingButton type="submit" className="h-11 flex-1 px-8 sm:flex-none" isLoading={save.isPending || isSaved} loadingText="Saving…">
          {willWait ? 'Save for approval' : 'Post to stock'}
        </LoadingButton>
      </div>
    </form>
  );
}
