'use client';

// Import from iBS: choose the file, check the products grouped by category, press Import.
// The app fills everything in (lib/ibs/plan-import.ts); staff fix what is wrong. Nothing is saved until Import, and
// iBS itself is never written to.

import { useRef, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { Upload } from 'lucide-react';
import type { CategoryRow } from '@/types/category';
import type { ImportPreview, ImportResult } from '@/types/product';
import { SHOP_CATEGORIES, checkRow, startRows, type DraftRow } from '@/lib/ibs/plan-import';
import { useConfirmImport, usePreviewImport } from '@/hooks/use-products';
import { useCategories } from '@/hooks/use-categories';
import { useWarnBeforeLeaving } from '@/hooks/use-warn-before-leaving';
import { useConfirm } from '@/components/providers/confirm-provider';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { CatalogTabs } from '@/app/internal/catalog/_components/catalog-tabs';
import { CARD, apiMessage } from '@/app/internal/catalog/_components/form-styles';
import { CategoryGroup } from './category-group';
import type { CategoryOptions } from './import-row';

const plural = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const LOSE_CHANGES = 'Your changes to this list are not imported yet and will be lost.';
const NO_CATEGORY = 'No category';

export function ImportWizard({ categories: initialCategories, canCreateCategories }: { categories: CategoryRow[]; canCreateCategories: boolean }) {
  const { data: categories = [], refetch: reloadCategories } = useCategories(initialCategories);
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [rows, setRows] = useState<DraftRow[]>([]);
  const [edited, setEdited] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const previewMut = usePreviewImport();
  const confirmMut = useConfirmImport();
  useWarnBeforeLeaving(edited, LOSE_CHANGES);
  const confirm = useConfirm();

  const onPick = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) {
      toast.error('File is over 2 MB');
      return;
    }
    if (edited && !(await confirm({ title: 'Load a different file?', description: 'Your changes to this list are not imported yet and will be lost.', confirmLabel: 'Load file', cancelLabel: 'Keep editing', destructive: true }))) return;
    setFile(f);
    setResult(null);
    setPreview(null);
    setRows([]);
    setEdited(false);
    previewMut.mutate(f, {
      onSuccess: (p) => {
        setPreview(p);
        setRows(startRows(p.rows, categories, canCreateCategories));
      },
      onError: (err) => toast.error(apiMessage(err)),
    });
  };

  const onChange = (code: string, patch: Partial<DraftRow>) => {
    setEdited(true);
    setRows((all) => all.map((r) => (r.code === code ? { ...r, ...patch } : r)));
  };

  const ticked = rows.filter((r) => r.include);
  const toFix = ticked.filter((r) => checkRow(r, r.inactiveInIbs).problems.length > 0).length;

  const onConfirm = () => {
    if (!file || !preview) return;
    confirmMut.mutate(
      {
        file,
        fileHash: preview.fileHash,
        rows: ticked.map(({ code, name, price, unit, storage, categoryId, newCategoryName }) => ({ code, name, price, unit, storage, categoryId, newCategoryName })),
      },
      {
        onSuccess: (r) => {
          setResult(r);
          setPreview(null);
          setRows([]);
          setEdited(false);
          toast.success('Import finished');
        },
        // The list stays as it is, so nothing typed is lost. Only a category someone deleted is cleared, to pick again.
        onError: async (err) => {
          toast.error(apiMessage(err));
          const { data } = await reloadCategories();
          if (!data) return;
          const ids = new Set(data.map((c) => c.id));
          setRows((all) => all.map((r) => (r.categoryId && !ids.has(r.categoryId) ? { ...r, categoryId: null } : r)));
        },
      },
    );
  };

  // Group the rows: anything flagged first, then one group per category in the shop's order.
  const labelOf = new Map(categories.map((c) => [c.id, c.parentName ? `${c.parentName} › ${c.name}` : c.name]));
  const flagged = rows.filter((r) => r.flagged);
  const groups = new Map<string, DraftRow[]>();
  for (const r of rows) {
    if (r.flagged) continue;
    const label = (r.categoryId ? labelOf.get(r.categoryId) : r.newCategoryName) ?? NO_CATEGORY;
    groups.set(label, [...(groups.get(label) ?? []), r]);
  }
  const rank = (label: string) => {
    const i = SHOP_CATEGORIES.findIndex((c) => c.toLowerCase() === label.toLowerCase());
    return i === -1 ? SHOP_CATEGORIES.length : i;
  };
  const sorted = [...groups].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b));

  const topNames = new Set(categories.filter((c) => !c.parentId).map((c) => c.name.trim().toLowerCase()));
  const options: CategoryOptions = {
    existing: categories.map((c) => ({ id: c.id, label: labelOf.get(c.id)! })).sort((a, b) => a.label.localeCompare(b.label)),
    toCreate: canCreateCategories ? SHOP_CATEGORIES.filter((c) => !topNames.has(c.toLowerCase())) : [],
  };

  return (
    <div className="min-w-0">
      <PageHeader
        eyebrow="Products"
        title="Import from iBS"
        description="Bring in the items already in iBS. Only new items are added; products already here are never changed. Nothing is saved until you press Import."
      />
      <CatalogTabs active="import" canImport />

      <div className="space-y-4">
        <section className={CARD} aria-labelledby="file-title">
          <h2 id="file-title" className="text-lg font-semibold text-foreground">1. Choose the iBS export</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            In SQLyog, run this query and export the result as CSV with <strong>Add column names</strong> ticked (up to 2 MB):
          </p>
          <pre className="mt-2 overflow-x-auto rounded-lg bg-muted px-3 py-2 text-sm text-foreground">SELECT * FROM mydinein.inv_refitem;</pre>
          <input
            ref={inputRef}
            type="file"
            accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
            className="sr-only"
            aria-label="iBS export file"
            onChange={(e) => {
              onPick(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button variant="outline" onClick={() => inputRef.current?.click()} disabled={previewMut.isPending || confirmMut.isPending}>
              <Upload /> {file ? 'Choose another file' : 'Choose file'}
            </Button>
            {file && <span className="text-sm text-foreground">{file.name}</span>}
            {previewMut.isPending && <span className="text-sm text-muted-foreground">Reading file…</span>}
          </div>
          {preview?.lastImport && (
            <p className="mt-3 text-xs text-muted-foreground">
              Last import {new Date(preview.lastImport.at).toLocaleString('en-PH')}
              {preview.lastImport.byLabel ? ` by ${preview.lastImport.byLabel}` : ''}
            </p>
          )}
        </section>

        {result && (
          <section className={CARD} aria-live="polite">
            <h2 className="text-lg font-semibold text-foreground">Import finished</h2>
            <p className="mt-2 text-sm text-foreground">
              {plural(result.created, 'product', 'products')} added
              {result.inactive > 0 && `, ${result.inactive.toLocaleString()} of them inactive`}
              {result.alreadyInApp > 0 && `. ${plural(result.alreadyInApp, 'item was', 'items were')} already in the webapp`}
              {result.notImported > 0 && `. ${plural(result.notImported, 'item was', 'items were')} not ticked`}.
            </p>
            <p className="mt-2 text-sm text-muted-foreground">New products start offline and new categories start hidden. Add photos, then switch them on.</p>
            {result.changeInIbs.length > 0 && (
              <div className="mt-4 rounded-lg bg-muted p-3">
                <h3 className="text-sm font-semibold text-foreground">Also change these in iBS</h3>
                <p className="mt-1 text-sm text-muted-foreground">You changed their price or UOM here, so receipts will be wrong until iBS matches.</p>
                <ul className="mt-2 space-y-1 text-sm text-foreground">
                  {result.changeInIbs.map((c) => (
                    <li key={c.code}>
                      {c.code} · {c.posName}: <strong>{c.price}</strong> per {c.unit}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <Button asChild className="mt-4">
              <Link href="/internal/catalog/products">Go to Products</Link>
            </Button>
          </section>
        )}

        {preview && (
          <>
            <div>
              <h2 className="text-lg font-semibold text-foreground">2. Check the products</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {plural(rows.length, 'new item', 'new items')} in this file
                {preview.alreadyInApp > 0 && ` · ${preview.alreadyInApp.toLocaleString()} already in the webapp`}. Click a category to see its products.
              </p>
            </div>

            {rows.length === 0 && <p className={CARD}>Nothing new to import. Every item in this file is already in the webapp or can&apos;t be read.</p>}

            <div className="space-y-2">
              {flagged.length > 0 && (
                <CategoryGroup
                  key={`${preview.fileHash}-check`}
                  title="Needs checking"
                  hint="Fix or untick the ones in red. The others are only notices."
                  rows={flagged}
                  options={options}
                  startOpen
                  disabled={confirmMut.isPending}
                  onChange={onChange}
                />
              )}
              {sorted.map(([label, list]) => (
                <CategoryGroup key={`${preview.fileHash}-${label}`} title={label} rows={list} options={options} disabled={confirmMut.isPending} onChange={onChange} />
              ))}
            </div>

            {preview.errors.length > 0 && (
              <section className={CARD}>
                <h3 className="font-semibold text-foreground">Can&apos;t be imported ({preview.errors.length.toLocaleString()})</h3>
                <p className="mt-1 text-sm text-muted-foreground">Fix these in iBS, then export again.</p>
                <ul className="mt-2 space-y-1 text-sm text-foreground">
                  {preview.errors.map((e) => (
                    <li key={e.line}>Line {e.line}: {e.message}</li>
                  ))}
                </ul>
              </section>
            )}

            {rows.length > 0 && (
              <section className={CARD}>
                <h2 className="text-lg font-semibold text-foreground">3. Import</h2>
                <p className="mt-1 text-sm text-muted-foreground" aria-live="polite">
                  {toFix > 0
                    ? `${plural(toFix, 'product needs', 'products need')} fixing or unticking first.`
                    : ticked.length === 0
                      ? 'Tick at least one product.'
                      : 'Products are added offline, so shoppers see nothing yet.'}
                </p>
                <Button className="mt-3" onClick={onConfirm} disabled={toFix > 0 || ticked.length === 0 || confirmMut.isPending}>
                  {confirmMut.isPending ? 'Importing…' : `Import ${plural(ticked.length, 'product', 'products')}`}
                </Button>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
