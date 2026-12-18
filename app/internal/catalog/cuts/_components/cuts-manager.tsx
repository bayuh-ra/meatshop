'use client';

// Cuts & prep options master data: filterable list and a side editor, saved in the database.

import { useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import type { CategoryRow } from '@/types/category';
import type { CutRow } from '@/types/cut';
import { useCuts, useDeleteCut } from '@/hooks/use-cuts';
import { useCategories } from '@/hooks/use-categories';
import { ApiError, errorMessage } from '@/lib/api-client';
import { queryKeys } from '@/constants/query-keys';
import { useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { CatalogTabs } from '@/app/internal/catalog/_components/catalog-tabs';
import { useCategoryGroups } from '@/app/internal/catalog/categories/_components/category-tree';
import { CutList, type CutFilter } from './cut-list';
import { CutForm, type CutFormTarget } from './cut-form';

type Props = {
  cuts: CutRow[];
  categories: CategoryRow[];
  perms: { create: boolean; update: boolean; delete: boolean };
};

/** What the side editor shows; an id (not the row) so it always reads the latest data. */
type View = { mode: 'edit'; id: string } | { mode: 'add' };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function CutsManager({ cuts: initialCuts, categories: initialCategories, perms }: Props) {
  const { data: cuts = [] } = useCuts(initialCuts);
  const { data: categories = [] } = useCategories(initialCategories);
  const { tops } = useCategoryGroups(categories);
  const qc = useQueryClient();
  const remove = useDeleteCut();
  const [filter, setFilter] = useState<CutFilter>('all');
  const [view, setView] = useState<View | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const [toDelete, setToDelete] = useState<CutRow | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);

  // A pill whose category lost its last cut falls back to All.
  const activeFilter = filter !== 'all' && cuts.some((c) => c.categories.some((k) => k.id === filter)) ? filter : 'all';
  const shown = activeFilter === 'all' ? cuts : cuts.filter((c) => c.categories.some((k) => k.id === activeFilter));

  // Nothing picked (or the picked one is gone): show the first listed cut, or a new one when there are none.
  const picked = view?.mode === 'edit' ? cuts.find((c) => c.id === view.id) : undefined;
  const newCut: CutFormTarget = { mode: 'add', categoryId: activeFilter === 'all' ? null : activeFilter };
  const target: CutFormTarget | null =
    view?.mode === 'add'
      ? perms.create
        ? newCut
        : null
      : picked
        ? { mode: 'edit', cut: picked }
        : shown[0]
          ? { mode: 'edit', cut: shown[0] }
          : perms.create
            ? newCut
            : null;
  const selectedId = target?.mode === 'edit' ? target.cut.id : null;
  const editorKey = target?.mode === 'edit' ? `${target.cut.id}-${target.cut.updatedAt}-${resetKey}` : `new-${target?.categoryId ?? 'all'}-${resetKey}`;

  const show = (next: View) => {
    setView(next);
    // Phones/tablets: the editor sits under the list, so bring it into view.
    if (window.matchMedia('(max-width: 1023px)').matches) {
      setTimeout(() => editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
    }
  };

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
        // Already deleted in another tab: reload so it leaves the list.
        if (err instanceof ApiError && err.status === 404) void qc.invalidateQueries({ queryKey: queryKeys.cuts });
      },
    });
  };

  return (
    <div className="min-w-0">
      <PageHeader
        eyebrow={plural(cuts.length, 'cut option', 'cut options')}
        title="Cuts & prep options"
        description="How shoppers can have their meat cut, with any add-on price and extra prep time."
        action={
          perms.create && (
            <Button onClick={() => show({ mode: 'add' })}>
              <Plus /> New cut option
            </Button>
          )
        }
      />
      <CatalogTabs active="cuts" canImport={perms.create} />

      <div className="grid grid-cols-1 items-start gap-4 md:gap-5 lg:grid-cols-[minmax(0,1fr)_420px] xl:grid-cols-[minmax(0,1fr)_480px]">
        <CutList cuts={cuts} tops={tops} filter={activeFilter} onFilter={setFilter} selectedId={selectedId} onSelect={(c) => show({ mode: 'edit', id: c.id })} />

        <div ref={editorRef} className="scroll-mt-20 lg:sticky lg:top-20">
          {target ? (
            <CutForm
              key={editorKey}
              target={target}
              tops={tops}
              perms={perms}
              onSaved={(id) => setView({ mode: 'edit', id })}
              onCancel={() => {
                if (view?.mode === 'add') setView(null);
                setResetKey((k) => k + 1);
              }}
              onDelete={setToDelete}
            />
          ) : (
            <p className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground shadow-sm">No cut options yet.</p>
          )}
        </div>
      </div>

      <Dialog open={toDelete !== null} onOpenChange={(open) => !open && setToDelete(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete {toDelete?.name}?</DialogTitle>
            <DialogDescription>Products stop offering it. This can&apos;t be undone.</DialogDescription>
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
