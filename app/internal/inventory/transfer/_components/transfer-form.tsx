'use client';

// Send stock (it leaves this branch now) or request stock (the other branch sends or declines): pick the branch,
// scan or search products, type quantities.

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Send, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { InventoryBranch, StockRow, TransferBranch } from '@/types/inventory';
import { formatQty } from '@/schema/inventory';
import { addTransferProduct, checkTransferLine, type TransferDraftLine } from '@/lib/transfer-lines';
import { useCreateTransfer, useReceivings, useStockLevels } from '@/hooks/use-inventory';
import { useWarnBeforeLeaving } from '@/hooks/use-warn-before-leaving';
import { LoadingButton } from '@/components/forms/loading-button';
import { PageHeader } from '@/components/page-header';
import { ProductThumb } from '@/components/product-thumb';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { CARD, FIELD, apiMessage } from '@/app/internal/catalog/_components/form-styles';
import { inventoryHref } from '@/app/internal/inventory/_components/branch-picker';
import { Field } from '@/app/internal/inventory/_components/field';
import { ProductScanBox, type ScanMessage } from '@/app/internal/inventory/_components/product-scan-box';

/** Same limit as transferSchema. */
const MAX_LINES = 100;
const SEND_COLUMNS = 'lg:grid-cols-[minmax(0,2fr)_8rem_13rem_10rem_2.75rem]';
const REQUEST_COLUMNS = 'lg:grid-cols-[minmax(0,2fr)_8rem_13rem_2.75rem]';

type Props = { mode: 'send' | 'request'; branch: InventoryBranch; others: TransferBranch[]; products: StockRow[] };

export function TransferForm({ mode, branch, others, products: initial }: Props) {
  const isSend = mode === 'send';
  const title = isSend ? 'Send stock' : 'Request stock';
  const router = useRouter();
  const { data: products = [] } = useStockLevels(branch.id, { branchId: branch.id, rows: initial });
  // With one other branch there is nothing to choose.
  const [otherId, setOtherId] = useState(others.length === 1 ? others[0].id : '');
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<TransferDraftLine[]>([]);
  const [message, setMessage] = useState<ScanMessage>({ text: 'Scan a barcode, or type a product name or code.' });
  /** 'branch', 'note', or a product id for its line. */
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [isSaved, setIsSaved] = useState(false);
  const save = useCreateTransfer();
  // Waiting deliveries are on the shelf but not in stock yet, so they cannot be sent. Warn only; nothing is blocked.
  const waitingCount = useReceivings(branch.id).data?.awaiting.length ?? 0;
  const formRef = useRef<HTMLFormElement>(null);
  const scanRef = useRef<HTMLInputElement>(null);

  const back = inventoryHref('transfers', branch.id);
  // Nobody at a location confirms, so stock sent there is done at once.
  const isToLocation = isSend && others.find((b) => b.id === otherId)?.type === 'storage';
  const columns = isSend ? SEND_COLUMNS : REQUEST_COLUMNS;
  const rows = lines.map((l) => {
    const product = products.find((p) => p.productId === l.productId);
    return { ...l, product, check: checkTransferLine(product, l.quantity, isSend) };
  });
  const toFix = rows.filter((r) => r.check.error).length;

  useWarnBeforeLeaving(!isSaved && (lines.length > 0 || !!note), 'This transfer is not saved yet.');

  const clearError = (key: string) => setErrors((cur) => Object.fromEntries(Object.entries(cur).filter(([k]) => k !== key)));
  // Waits for the new line or the error to be on the page.
  const focusLater = (selector: string) => setTimeout(() => formRef.current?.querySelector<HTMLElement>(selector)?.focus(), 0);

  function handleAdd(p: StockRow, how: 'scan' | 'search') {
    const r = addTransferProduct(lines, p);
    if (r.lines.length > MAX_LINES) return setMessage({ text: `One transfer can hold ${MAX_LINES} products.`, isError: true });
    setLines(r.lines);
    clearError(p.productId);
    const quantity = r.lines.find((l) => l.productId === p.productId)?.quantity;
    setMessage({
      text: !r.isRepeat
        ? `${p.name} added.`
        : p.unit === 'kg'
          ? `${p.name} is already on the list. Update its weight.`
          : `${p.name}: quantity is now ${quantity}.`,
    });
    if (how === 'search' || p.unit === 'kg') focusLater(`[data-line="${p.productId}"] input`);
  }

  function handleRemove(productId: string, name: string) {
    setLines((ls) => ls.filter((l) => l.productId !== productId));
    setMessage({ text: `${name} removed.` });
    scanRef.current?.focus();
  }

  // Enter goes back to the scan box and never saves by accident (a scanner presses Enter too).
  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key !== 'Enter' || (e.target as HTMLElement).tagName !== 'INPUT' || e.defaultPrevented) return;
    e.preventDefault();
    scanRef.current?.focus();
  }

  function showErrors(next: Record<string, string>) {
    setErrors(next);
    focusLater('[aria-invalid="true"]');
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    const next: Record<string, string> = {};
    if (!otherId) next.branch = 'Pick a branch';
    for (const r of rows) if (r.check.error) next[r.productId] = r.check.error;
    if (Object.keys(next).length) return showErrors(next);
    setErrors({});
    if (!lines.length) {
      setMessage({ text: 'Add at least one product.', isError: true });
      scanRef.current?.focus();
      return;
    }

    save.mutate(
      {
        mode,
        fromBranchId: isSend ? branch.id : otherId,
        toBranchId: isSend ? otherId : branch.id,
        ...(note.trim() ? { note: note.trim() } : {}),
        lines: lines.map((l) => ({ productId: l.productId, quantity: l.quantity.trim() })),
      },
      {
        onSuccess: ({ id, number }) => {
          setIsSaved(true);
          toast.success(isSend ? `Sent as ${number}` : `Requested as ${number}`);
          // A location gets a paper delivery form with the stock.
          router.replace(isToLocation ? `/internal/inventory/transfer/${id}/print` : back);
        },
        onError: (err) => {
          setFormError(apiMessage(err));
          if (!(err instanceof ApiError) || !err.fields) return;
          // The API names lines by position ("lines.0.quantity") and the other branch by its side.
          const keyOf = (name: string) => {
            const i = /^lines\.(\d+)\./.exec(name)?.[1];
            if (i !== undefined) return lines[Number(i)]?.productId ?? name;
            return name === 'fromBranchId' || name === 'toBranchId' ? 'branch' : name;
          };
          showErrors(Object.fromEntries(Object.entries(err.fields).map(([k, v]) => [keyOf(k), v[0] ?? 'Check this field'])));
        },
      },
    );
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} onKeyDown={handleKeyDown} noValidate aria-label={title} className="min-w-0">
      <Link href={back} className="mb-2 inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-primary hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> Back to transfers
      </Link>
      <PageHeader
        eyebrow={branch.name}
        title={title}
        description={
          isToLocation
            ? 'Stock leaves this branch now, earliest expiry first. Nobody at a location uses the app, so it is done when you send it. Print the delivery form next.'
            : isSend
              ? 'Stock leaves this branch now, earliest expiry first. The other branch confirms when it arrives.'
              : 'The other branch sends or declines your request. Stock moves only when they send it.'
        }
      />
      {isSend && waitingCount > 0 && (
        <p role="status" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
          {waitingCount === 1 ? '1 delivery at this branch is' : `${waitingCount} deliveries at this branch are`} waiting for approval.
          Their items are not in stock yet.
        </p>
      )}

      <section aria-label="Transfer details" className={cn(CARD, 'mb-4 grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]')}>
        <Field label={isSend ? 'Send to *' : 'Request from *'} error={errors.branch}>
          <select
            aria-label={isSend ? 'Send to' : 'Request from'}
            aria-invalid={errors.branch ? true : undefined}
            className={cn(FIELD, 'h-11')}
            value={otherId}
            onChange={(e) => {
              setOtherId(e.target.value);
              clearError('branch');
            }}
          >
            <option value="">Pick a branch</option>
            {others.map((b) => (
              <option key={b.id} value={b.id}>
                {b.type === 'storage' ? `${b.name} (location)` : b.name}
              </option>
            ))}
          </select>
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

      <section
        aria-label={isSend ? 'Products to send' : 'Products to request'}
        className="mt-3 overflow-hidden rounded-xl border border-border bg-card shadow-sm"
      >
        {rows.length === 0 ? (
          <p className="px-4 py-10 text-center text-muted-foreground">No products yet. Scan a barcode or search to add the first one.</p>
        ) : (
          <>
            <div
              aria-hidden
              className={cn('hidden gap-5 bg-muted px-4 py-2.5 text-sm font-semibold text-muted-foreground lg:grid', columns)}
            >
              <span>Product</span>
              <span className="text-right">On hand here</span>
              <span>Quantity *</span>
              {isSend && <span className="text-right">Left after sending</span>}
              <span />
            </div>
            <ul className="divide-y divide-border">
              {rows.map(({ productId, quantity, product, check }) => {
                const name = product?.name ?? 'Product no longer at this branch';
                // Too much is shown while typing; other mistakes wait for Send.
                const error = errors[productId] ?? (check.isOver ? check.error : undefined);
                return (
                  <li
                    key={productId}
                    data-line={productId}
                    aria-label={name}
                    className={cn('relative grid grid-cols-2 items-center gap-x-5 gap-y-3 px-4 py-3', columns)}
                  >
                    <div className="col-span-full flex min-w-0 items-center gap-3 pr-12 lg:col-span-1 lg:pr-0">
                      <ProductThumb url={product?.photoUrl} />
                      <div className="min-w-0">
                        <p className="font-semibold text-foreground">{name}</p>
                        <p className="text-sm text-muted-foreground">{product?.sku}</p>
                      </div>
                    </div>
                    <p className="text-sm lg:text-right lg:text-base">
                      <span className="block text-muted-foreground lg:hidden">On hand here</span>
                      {product ? formatQty(product.unit, product.onHand) : '—'}
                    </p>
                    <div className={cn('max-lg:order-last max-lg:col-span-full', !isSend && 'max-lg:order-none max-lg:col-span-1')}>
                      <span className="relative block">
                        <input
                          inputMode="decimal"
                          aria-label={`Quantity of ${name}`}
                          aria-invalid={error ? true : undefined}
                          placeholder="0"
                          className={cn(FIELD, 'h-11 scroll-mb-36 pr-14', !quantity && 'border-brand-gold')}
                          value={quantity}
                          onChange={(e) => {
                            const typed = e.target.value;
                            setLines((ls) => ls.map((l) => (l.productId === productId ? { ...l, quantity: typed } : l)));
                            clearError(productId);
                          }}
                        />
                        <span
                          className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground"
                          aria-hidden
                        >
                          {product?.unit}
                        </span>
                      </span>
                      {error && <p className="mt-1 text-sm text-destructive">{error}</p>}
                    </div>
                    {isSend && (
                      <p className="text-sm font-semibold lg:text-right lg:text-base">
                        <span className="block font-normal text-muted-foreground lg:hidden">Left after sending</span>
                        {product && check.left !== null ? formatQty(product.unit, check.left) : '—'}
                      </p>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="absolute top-3 right-2 size-11 text-muted-foreground lg:static"
                      aria-label={`Remove ${name}`}
                      onClick={() => handleRemove(productId, name)}
                    >
                      <Trash2 />
                    </Button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      <div className="sticky bottom-3 mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3 shadow-lg sm:px-4">
        <div className="min-w-0 flex-[1_1_12rem]">
          <p className="font-bold text-foreground">
            {lines.length} {lines.length === 1 ? 'product' : 'products'}
          </p>
          {formError ? (
            <p role="alert" className="text-sm text-destructive">
              {formError}
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              {!lines.length
                ? 'Add at least one product'
                : toFix
                  ? `${toFix} ${toFix === 1 ? 'product needs' : 'products need'} a quantity check`
                  : !otherId
                    ? 'Pick a branch'
                    : isSend
                      ? 'Ready to send'
                      : 'Ready to request'}
            </p>
          )}
        </div>
        <Button asChild variant="outline" className="h-11 px-5">
          <Link href={back}>Cancel</Link>
        </Button>
        <LoadingButton
          type="submit"
          className="h-11 flex-1 px-6 sm:flex-none"
          isLoading={save.isPending || isSaved}
          loadingText={isSend ? 'Sending…' : 'Requesting…'}
        >
          <Send /> {title}
        </LoadingButton>
      </div>
    </form>
  );
}
