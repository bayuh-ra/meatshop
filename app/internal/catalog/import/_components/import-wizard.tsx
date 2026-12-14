'use client';

// Import from iBS: 1) pick the item export, 2) map classes and check the preview, 3) confirm.
// Nothing is saved until Import is pressed; iBS itself is never written to.

import { useRef, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { Upload } from 'lucide-react';
import type { CategoryRow } from '@/types/category';
import type { ImportPreview, ImportResult } from '@/types/product';
import { useConfirmImport, usePreviewImport } from '@/hooks/use-products';
import { useCategories } from '@/hooks/use-categories';
import { ApiError } from '@/lib/api-client';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { CatalogTabs } from '@/app/internal/catalog/_components/catalog-tabs';
import { CARD, apiMessage } from '@/app/internal/catalog/_components/form-styles';
import { ClassMapTable } from './class-map-table';
import { PreviewList } from './preview-list';

const plural = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

export function ImportWizard({ categories: initialCategories, canCreateCategories }: { categories: CategoryRow[]; canCreateCategories: boolean }) {
  const { data: categories = [] } = useCategories(initialCategories);
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const previewMut = usePreviewImport();
  const confirmMut = useConfirmImport();

  const runPreview = (f: File) => {
    setResult(null);
    previewMut.mutate(f, {
      onSuccess: setPreview,
      onError: (err) => {
        setPreview(null);
        toast.error(apiMessage(err));
      },
    });
  };

  const onPick = (f: File | undefined) => {
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) {
      toast.error('File is over 2 MB');
      return;
    }
    setFile(f);
    runPreview(f);
  };

  const onConfirm = () => {
    if (!file || !preview) return;
    confirmMut.mutate(
      { file, fileHash: preview.fileHash },
      {
        onSuccess: (r) => {
          setResult(r);
          setPreview(null);
          toast.success('Import finished');
        },
        onError: (err) => {
          toast.error(apiMessage(err));
          // The file or the mapping changed since the preview: show the fresh picture.
          if (err instanceof ApiError && (err.code === 'FILE_CHANGED' || err.code === 'UNMAPPED')) runPreview(file);
        },
      },
    );
  };

  const blocked = !preview || preview.unmappedClasses.length > 0;
  const nothingToDo = preview && preview.create.length + preview.update.length + preview.goOffline.length + preview.missingBranchRows === 0;

  return (
    <div className="min-w-0">
      <CatalogTabs active="products" />
      <PageHeader
        eyebrow="Products"
        title="Import from iBS"
        description="iBS is the source of truth for item codes, names, prices and units. Export the item list from iBS and load it here. Nothing changes until you press Import."
      />

      <div className="space-y-4">
        <section className={CARD} aria-labelledby="file-title">
          <h2 id="file-title" className="text-lg font-semibold text-foreground">1. Choose the iBS export</h2>
          <p className="mt-1 text-sm text-muted-foreground">In SQLyog, run this query and export the result as CSV or tab-separated (up to 2 MB):</p>
          <pre className="mt-2 overflow-x-auto rounded-lg bg-muted px-3 py-2 text-sm text-foreground">SELECT * FROM mydinein.inv_refitem;</pre>
          <p className="mt-2 text-sm text-muted-foreground">
            Tick <strong>Add column names</strong> when exporting.
          </p>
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
              {plural(result.created, 'product', 'products')} added, {result.updated.toLocaleString()} updated, {result.unchanged.toLocaleString()} unchanged,{' '}
              {result.skipped.toLocaleString()} skipped, {result.errors.toLocaleString()} rows with errors, {result.wentOffline.toLocaleString()} taken offline.
            </p>
            <p className="mt-2 text-sm text-muted-foreground">New products start offline. Add photos and switch them online per branch.</p>
            <Button asChild className="mt-3">
              <Link href="/internal/catalog/products">Go to Products</Link>
            </Button>
          </section>
        )}

        {preview && (
          <>
            <ClassMapTable
              key={preview.fileHash + preview.unmappedClasses.join()}
              classes={preview.classes} categories={categories}
              canCreateCategories={canCreateCategories}
              onSaved={() => file && runPreview(file)}
            />

            <section className={CARD} aria-labelledby="preview-title">
              <h2 id="preview-title" className="text-lg font-semibold text-foreground">2. Check the changes</h2>
              <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                {[
                  ['New', preview.create.length],
                  ['Updated', preview.update.length],
                  ['Unchanged', preview.unchanged],
                  ['Errors', preview.errors.length],
                ].map(([label, n]) => (
                  <div key={label} className="rounded-lg bg-muted p-3">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="text-2xl font-semibold text-foreground">{Number(n).toLocaleString()}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <PreviewList preview={preview} />

            <section className={CARD}>
              <h2 className="text-lg font-semibold text-foreground">3. Import</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {preview.unmappedClasses.length
                  ? `Map these iBS classes first: ${preview.unmappedClasses.join(', ')}`
                  : nothingToDo
                    ? 'Everything already matches iBS. Nothing to import.'
                    : 'New products are added offline. Prices update on every active branch.'}
              </p>
              <Button className="mt-3" onClick={onConfirm} disabled={blocked || !!nothingToDo || confirmMut.isPending || previewMut.isPending}>
                {confirmMut.isPending ? 'Importing…' : 'Import'}
              </Button>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
