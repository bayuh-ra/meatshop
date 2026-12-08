'use client';

// Categories master data: customer-app order, category tree and a side editor, saved in the database.

import { useRef, useState } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import type { CategoryRow } from '@/types/category';
import { useCategories, useDeleteCategory, useMoveCategory } from '@/hooks/use-categories';
import { errorMessage } from '@/lib/api-client';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { NO_COLOR, stripes } from './category-colors';
import { CategoryTree, useCategoryGroups } from './category-tree';
import { CategoryForm, type CategoryFormTarget } from './category-form';

type Props = {
  categories: CategoryRow[];
  perms: { create: boolean; update: boolean; delete: boolean };
};

const TABS = [
  { label: 'Products', href: '/internal/catalog/products' },
  { label: 'Categories', href: '/internal/catalog/categories' },
  { label: 'Cuts & prep options', href: '/internal/catalog/cuts' },
];

/** What the side editor shows; an id (not the row) so it always reads the latest data. */
type View = { mode: 'edit'; id: string } | { mode: 'add'; parentId: string | null };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function CategoriesManager({ categories: initial, perms }: Props) {
  const { data: categories = [] } = useCategories(initial);
  const { tops } = useCategoryGroups(categories);
  const move = useMoveCategory();
  const remove = useDeleteCategory();
  const [view, setView] = useState<View | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const [toDelete, setToDelete] = useState<CategoryRow | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);

  // Nothing picked (or the picked one is gone): show the first category, or a new one when there are none.
  const picked = view?.mode === 'edit' ? categories.find((c) => c.id === view.id) : undefined;
  const target: CategoryFormTarget | null =
    view?.mode === 'add'
      ? (perms.create ? view : null)
      : picked
        ? { mode: 'edit', category: picked }
        : tops[0]
          ? { mode: 'edit', category: tops[0] }
          : perms.create
            ? { mode: 'add', parentId: null }
            : null;
  const selectedId = target?.mode === 'edit' ? target.category.id : null;
  const editorKey =
    target?.mode === 'edit' ? `${target.category.id}-${target.category.updatedAt}-${resetKey}` : `new-${target?.parentId ?? 'top'}-${resetKey}`;

  const show = (next: View) => {
    setView(next);
    // Phones/tablets: the editor sits under the tree, so bring it into view.
    if (window.matchMedia('(max-width: 1023px)').matches) {
      setTimeout(() => editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
    }
  };

  const onMove = (c: CategoryRow, direction: 'up' | 'down') =>
    move.mutate({ id: c.id, direction }, { onError: (err) => toast.error(errorMessage(err)) });

  const onDelete = () => {
    if (!toDelete) return;
    const { name } = toDelete;
    remove.mutate(toDelete.id, {
      onSuccess: () => {
        toast.success(`${name} deleted`);
        setToDelete(null);
        setView(null);
      },
      onError: (err) => {
        toast.error(errorMessage(err));
        setToDelete(null);
      },
    });
  };

  return (
    <div className="min-w-0">
      <nav aria-label="Catalog sections" className="mb-4 flex gap-1 border-b border-border">
        {TABS.map((t) => {
          const isActive = t.href === '/internal/catalog/categories';
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={isActive ? 'page' : undefined}
              className={
                isActive
                  ? '-mb-px border-b-2 border-primary px-3 py-2 text-sm font-medium text-foreground'
                  : 'px-3 py-2 text-sm text-muted-foreground hover:text-foreground'
              }
            >
              {t.label}
            </Link>
          );
        })}
      </nav>

      <PageHeader
        eyebrow={`${plural(tops.length, 'category', 'categories')} · ${plural(categories.length - tops.length, 'subcategory', 'subcategories')}`}
        title="Categories"
        description="The order here is the order on the customer app's home screen."
        action={
          perms.create && (
            <Button onClick={() => show({ mode: 'add', parentId: null })}>
              <Plus /> Add category
            </Button>
          )
        }
      />

      {/* Customer app order */}
      <section className="mb-4 rounded-xl border border-border bg-card p-4 shadow-sm sm:p-5 md:mb-5 lg:p-6">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
          <h2 className="font-display! text-2xl leading-tight text-brand-ink">Customer app order</h2>
          <p className="text-sm text-muted-foreground sm:pt-1.5 sm:text-right">The home screen, left to right. Reorder with the arrows below.</p>
        </div>
        {tops.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">Categories you add show up here.</p>
        ) : (
          <ol className="-mx-4 mt-4 flex gap-4 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:gap-6 sm:px-0">
            {tops.map((c) => {
              const color = c.color ?? NO_COLOR;
              return (
                <li key={c.id} className="w-[76px] shrink-0">
                  <button
                    type="button"
                    onClick={() => show({ mode: 'edit', id: c.id })}
                    className={cn('flex w-full flex-col items-center gap-1.5 text-center', !c.showInApp && 'opacity-50')}
                  >
                    <span
                      className={cn('relative size-[66px] overflow-hidden rounded-full border-2 bg-background', selectedId === c.id && 'ring-4 ring-primary/15')}
                      style={{ borderColor: color }}
                    >
                      {c.photoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- public bucket URL
                        <img src={c.photoUrl} alt="" className="absolute inset-[3px] size-[calc(100%-6px)] rounded-full object-cover" />
                      ) : (
                        <span className="absolute inset-[3px] rounded-full" style={stripes(color)} aria-hidden />
                      )}
                    </span>
                    <span className="text-xs leading-tight font-semibold text-foreground">{c.name}</span>
                    {!c.showInApp && <span className="-mt-1 text-[10px] text-muted-foreground">Hidden</span>}
                  </button>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <div className="grid grid-cols-1 items-start gap-4 md:gap-5 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_400px]">
        <CategoryTree
          categories={categories}
          selectedId={selectedId}
          perms={perms}
          isBusy={move.isPending}
          onSelect={(c) => show({ mode: 'edit', id: c.id })}
          onAddSub={(c) => show({ mode: 'add', parentId: c.id })}
          onMove={onMove}
        />

        <div ref={editorRef} className="scroll-mt-20 lg:sticky lg:top-20">
          {target ? (
            <CategoryForm
              key={editorKey}
              target={target}
              categories={categories}
              perms={perms}
              onSaved={(id) => setView({ mode: 'edit', id })}
              onCancel={() => {
                if (view?.mode === 'add') setView(null);
                setResetKey((k) => k + 1);
              }}
              onDelete={setToDelete}
            />
          ) : (
            <p className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground shadow-sm">No categories yet.</p>
          )}
        </div>
      </div>

      <Dialog open={toDelete !== null} onOpenChange={(open) => !open && setToDelete(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete {toDelete?.name}?</DialogTitle>
            <DialogDescription>This can&apos;t be undone.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setToDelete(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={onDelete} disabled={remove.isPending}>
              {remove.isPending ? 'Deleting…' : 'Delete'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
