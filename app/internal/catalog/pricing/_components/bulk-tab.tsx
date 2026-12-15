'use client';

// Bulk change: pick products and branches, raise or lower by % or ₱, preview old → new, then apply all at once.

import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { toast } from 'sonner';
import type { CategoryRow } from '@/types/category';
import type { BulkDirection, BulkLine, BulkMode, BulkRounding, PriceBranch } from '@/types/pricing';
import { bulkInputSchema } from '@/schema/pricing';
import { useBulkApply, useBulkPreview } from '@/hooks/use-pricing';
import { LoadingButton } from '@/components/forms/loading-button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { CARD, FIELD, LABEL, apiMessage, peso } from '@/app/internal/catalog/_components/form-styles';
import { categoryOptions } from './prices-tab';

type Form = { categoryId: string; branchId: string; direction: BulkDirection; mode: BulkMode; amount: string; round: BulkRounding };

export function BulkTab({ branches, categories }: { branches: PriceBranch[]; categories: CategoryRow[] }) {
  const [form, setForm] = useState<Form>({ categoryId: 'all', branchId: 'all', direction: 'raise', mode: 'percent', amount: '', round: 'none' });
  const [lines, setLines] = useState<BulkLine[] | null>(null);
  const [error, setError] = useState('');
  const preview = useBulkPreview();
  const apply = useBulkApply();

  // Any change to the rule drops the preview, so Apply always saves what is on screen.
  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setLines(null);
    setError('');
  };

  const runPreview = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const amount = Number(form.amount.trim() || NaN);
    if (!Number.isFinite(amount)) return setError('Enter an amount above 0');
    const parsed = bulkInputSchema.safeParse({
      categoryId: form.categoryId === 'all' ? null : form.categoryId,
      branchId: form.branchId === 'all' ? null : form.branchId,
      direction: form.direction,
      mode: form.mode,
      amount,
      round: form.round,
    });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Check the amount');
    preview.mutate(parsed.data, { onSuccess: setLines, onError: (err) => setError(apiMessage(err)) });
  };

  const bad = lines?.filter((l) => l.error) ?? [];
  const onApply = () => {
    if (!lines?.length || bad.length) return;
    apply.mutate(
      { lines: lines.map((l) => ({ branchProductId: l.branchProductId, oldCents: l.oldCents, newCents: l.newCents })) },
      {
        onSuccess: ({ changed }) => {
          toast.success(`${changed.toLocaleString()} ${changed === 1 ? 'price' : 'prices'} changed`);
          setLines(null);
        },
        onError: (err) => {
          setError(apiMessage(err));
          setLines(null);
        },
      },
    );
  };

  const select = 'h-10 w-full';
  return (
    <div className="space-y-4">
      <form onSubmit={runPreview} className={cn(CARD, 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3')} noValidate>
        <label className="block">
          <span className={LABEL}>Products</span>
          <select aria-label="Products" className={cn(FIELD, select, 'mt-1')} value={form.categoryId} onChange={(e) => set('categoryId', e.target.value)}>
            <option value="all">All products</option>
            {categoryOptions(categories).map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={LABEL}>Branch</span>
          <select aria-label="Branch" className={cn(FIELD, select, 'mt-1')} value={form.branchId} onChange={(e) => set('branchId', e.target.value)}>
            {branches.length > 1 && <option value="all">All branches</option>}
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        <fieldset>
          <legend className={LABEL}>Direction</legend>
          <div className="mt-1 inline-flex rounded-xl bg-muted p-1" role="group">
            {(['raise', 'lower'] as const).map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={form.direction === d}
                onClick={() => set('direction', d)}
                className={cn('rounded-lg px-4 py-1.5 text-sm', form.direction === d ? 'bg-card font-semibold text-foreground shadow-sm' : 'text-muted-foreground')}
              >
                {d === 'raise' ? 'Raise' : 'Lower'}
              </button>
            ))}
          </div>
        </fieldset>
        <div>
          <span className={LABEL}>Amount</span>
          <div className="mt-1 flex gap-2">
            <input inputMode="decimal" aria-label="Amount" className={cn(FIELD, 'h-10')} value={form.amount} onChange={(e) => set('amount', e.target.value)} />
            <select aria-label="Amount type" className={cn(FIELD, 'h-10 w-24')} value={form.mode} onChange={(e) => set('mode', e.target.value as BulkMode)}>
              <option value="percent">%</option>
              <option value="peso">₱</option>
            </select>
          </div>
        </div>
        <label className="block">
          <span className={LABEL}>Rounding</span>
          <select aria-label="Rounding" className={cn(FIELD, select, 'mt-1')} value={form.round} onChange={(e) => set('round', e.target.value as BulkRounding)}>
            <option value="none">No rounding</option>
            <option value="peso">To whole peso</option>
          </select>
        </label>
        <div className="flex items-end">
          <LoadingButton type="submit" variant="outline" isLoading={preview.isPending} loadingText="Working…">
            Preview
          </LoadingButton>
        </div>
      </form>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {lines && (
        <section className={cn(CARD, 'p-0 sm:p-0')} aria-label="Preview">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
            <p className="text-sm text-foreground">
              {lines.length === 0
                ? 'No prices would change.'
                : `${lines.length.toLocaleString()} ${lines.length === 1 ? 'price' : 'prices'} will change.`}
              {bad.length > 0 && <span className="text-destructive"> {bad.length.toLocaleString()} below ₱0.01 or too high: change the amount.</span>}
            </p>
            <LoadingButton type="button" onClick={onApply} disabled={!lines.length || bad.length > 0} isLoading={apply.isPending} loadingText="Saving…">
              Apply
            </LoadingButton>
          </div>
          {lines.length > 0 && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Product</TableHead>
                  <TableHead>Branch</TableHead>
                  <TableHead className="text-right">Old</TableHead>
                  <TableHead className="w-0" />
                  <TableHead>New</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map((l) => (
                  <TableRow key={l.branchProductId}>
                    <TableCell className="pl-4">
                      <p className="font-medium text-foreground">{l.name}</p>
                      <p className="text-xs text-muted-foreground">{l.sku}</p>
                    </TableCell>
                    <TableCell className="text-sm">{l.branchName}</TableCell>
                    <TableCell className="text-right text-muted-foreground">{peso(l.oldCents)}</TableCell>
                    <TableCell>
                      <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden />
                    </TableCell>
                    <TableCell className={cn('font-semibold', l.error ? 'text-destructive' : 'text-foreground')}>
                      {peso(l.newCents)}
                      {l.error && <span className="ml-2 text-xs font-normal">{l.error}</span>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </section>
      )}
    </div>
  );
}
