'use client';

// Stock levels of one branch: on hand (non-expired batches), reorder point, status and expired quantity.
// Row actions: Batches, Adjust, Reorder point, Write off expired.

import { useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { toast } from 'sonner';
import type { StockRow, StockStatus } from '@/types/inventory';
import { formatQty } from '@/schema/inventory';
import { useStockLevels, useWriteOffExpired } from '@/hooks/use-inventory';
import { useDataTableClient } from '@/hooks/use-data-table-client';
import { useFormDialog } from '@/hooks/use-form-dialog';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableColumnHeader } from '@/components/data-table/data-table-column-header';
import { DataTableSearch } from '@/components/data-table/data-table-search';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { LoadingButton } from '@/components/forms/loading-button';
import { cn } from '@/lib/utils';
import { apiMessage } from '@/app/internal/catalog/_components/form-styles';
import { BatchesSheet } from './batches-sheet';
import { AdjustDialog, ReorderDialog } from './adjust-dialog';

type Filter = 'all' | StockStatus;
// Expired sits immediately right of Out (TECH-STACK §8.7).
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'in_stock', label: 'In stock' },
  { key: 'low', label: 'Low' },
  { key: 'out', label: 'Out' },
  { key: 'expired', label: 'Expired' },
];

export const STATUS: Record<StockStatus, { label: string; cls: string }> = {
  in_stock: { label: 'In stock', cls: 'bg-green-50 text-green-800' },
  low: { label: 'Low', cls: 'bg-amber-50 text-amber-800' },
  out: { label: 'Out', cls: 'bg-red-50 text-red-700' },
  expired: { label: 'Expired', cls: 'bg-stone-200 text-stone-800' },
};

function StatusPills({ statuses }: { statuses: StockStatus[] }) {
  return (
    <span className="flex flex-wrap gap-1">
      {statuses.map((s) => (
        <span key={s} className={cn('rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap', STATUS[s].cls)}>
          {STATUS[s].label}
        </span>
      ))}
    </span>
  );
}

type Props = { branchId: string; initial?: { branchId: string; rows: StockRow[] }; canUpdate: boolean; today: string };

export function StockTab({ branchId, initial, canUpdate, today }: Props) {
  const { data: rows = [], isFetching, error } = useStockLevels(branchId, initial);
  const [filter, setFilter] = useState<Filter>('all');
  const [batchesOf, setBatchesOf] = useState<StockRow | null>(null);
  const [writeOff, setWriteOff] = useState<StockRow | null>(null);
  const adjust = useFormDialog<StockRow>();
  const reorder = useFormDialog<StockRow>();
  const { open: openAdjust } = adjust;
  const { open: openReorder } = reorder;

  const shown = useMemo(() => (filter === 'all' ? rows : rows.filter((r) => r.statuses.includes(filter))), [rows, filter]);
  const columns = useMemo<ColumnDef<StockRow>[]>(
    () => [
      {
        accessorKey: 'name',
        header: ({ column }) => <DataTableColumnHeader column={column} title="Product" />,
        cell: ({ row }) => <span className="font-medium">{row.original.name}</span>,
      },
      { accessorKey: 'sku', header: ({ column }) => <DataTableColumnHeader column={column} title="Code" /> },
      {
        id: 'category',
        accessorFn: (r) => r.categoryName ?? '',
        header: ({ column }) => <DataTableColumnHeader column={column} title="Category" />,
        cell: ({ row }) => row.original.categoryName ?? <span className="text-muted-foreground">No category</span>,
      },
      {
        accessorKey: 'onHand',
        header: ({ column }) => <DataTableColumnHeader column={column} title="On hand" />,
        cell: ({ row }) => <span className="font-semibold whitespace-nowrap">{formatQty(row.original.unit, row.original.onHand)}</span>,
        enableGlobalFilter: false,
      },
      {
        accessorKey: 'reorderPoint',
        header: ({ column }) => <DataTableColumnHeader column={column} title="Reorder point" />,
        cell: ({ row }) => <span className="whitespace-nowrap">{row.original.reorderPoint ? formatQty(row.original.unit, row.original.reorderPoint) : '—'}</span>,
        enableGlobalFilter: false,
      },
      {
        id: 'status',
        accessorFn: (r) => r.statuses.join(' '),
        header: ({ column }) => <DataTableColumnHeader column={column} title="Status" />,
        cell: ({ row }) => <StatusPills statuses={row.original.statuses} />,
        enableGlobalFilter: false,
      },
      {
        accessorKey: 'expiredQty',
        header: ({ column }) => <DataTableColumnHeader column={column} title="Expired" />,
        cell: ({ row }) =>
          row.original.expiredQty ? (
            <span className="font-medium whitespace-nowrap text-red-700">{formatQty(row.original.unit, row.original.expiredQty)}</span>
          ) : (
            '—'
          ),
        enableGlobalFilter: false,
      },
      {
        id: 'actions',
        header: () => <span className="sr-only">Actions</span>,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="flex justify-end gap-1">
              <Button variant="outline" size="sm" aria-label={`Batches of ${r.name}`} onClick={() => setBatchesOf(r)}>
                Batches
              </Button>
              {canUpdate && (
                <>
                  <Button variant="outline" size="sm" aria-label={`Adjust ${r.name}`} onClick={() => openAdjust(r)}>
                    Adjust
                  </Button>
                  <Button variant="outline" size="sm" aria-label={`Reorder point of ${r.name}`} onClick={() => openReorder(r)}>
                    Reorder point
                  </Button>
                  {r.expiredQty > 0 && (
                    <Button variant="outline" size="sm" className="text-destructive" aria-label={`Write off expired ${r.name}`} onClick={() => setWriteOff(r)}>
                      Write off expired
                    </Button>
                  )}
                </>
              )}
            </div>
          );
        },
        enableSorting: false,
        enableGlobalFilter: false,
      },
    ],
    [canUpdate, openAdjust, openReorder],
  );
  const { table, globalFilter, setGlobalFilter } = useDataTableClient({ data: shown, columns, initialPageSize: 25 });
  const count = (k: Filter) => (k === 'all' ? rows.length : rows.filter((r) => r.statuses.includes(k)).length);

  return (
    <section aria-label="Stock levels" className="min-w-0">
      <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Status">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            aria-pressed={filter === f.key}
            onClick={() => setFilter(f.key)}
            className={cn(
              'rounded-full border px-3 py-1 text-sm font-medium',
              filter === f.key ? 'border-primary bg-primary text-white' : 'border-[#e3d6cc] bg-white text-[#1d1716] hover:bg-[#faf7f4]',
            )}
          >
            {f.label} <span className="opacity-70">{count(f.key)}</span>
          </button>
        ))}
      </div>

      {error ? (
        <p role="alert" className="rounded-xl border border-border bg-card p-5 text-sm text-destructive">
          {apiMessage(error)}
        </p>
      ) : (
        <DataTable
          table={table}
          emptyText={isFetching ? 'Loading…' : rows.length ? 'No products match these filters.' : 'No products at this branch yet.'}
          toolbar={<DataTableSearch value={globalFilter} onChange={setGlobalFilter} placeholder="Search products" />}
        />
      )}

      <BatchesSheet row={batchesOf} onClose={() => setBatchesOf(null)} />
      <AdjustDialog isOpen={adjust.isOpen} row={adjust.record} today={today} onClose={adjust.close} />
      <ReorderDialog isOpen={reorder.isOpen} row={reorder.record} onClose={reorder.close} />
      <WriteOffDialog row={writeOff} onClose={() => setWriteOff(null)} />
    </section>
  );
}

function WriteOffDialog({ row, onClose }: { row: StockRow | null; onClose: () => void }) {
  const writeOff = useWriteOffExpired();
  const [error, setError] = useState('');

  function confirm() {
    if (!row) return;
    setError('');
    writeOff.mutate(
      { branchProductId: row.branchProductId },
      {
        onSuccess: ({ quantity }) => {
          toast.success(`${formatQty(row.unit, quantity)} written off`);
          onClose();
        },
        onError: (err) => setError(apiMessage(err)),
      },
    );
  }

  return (
    <Dialog open={!!row} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Write off expired stock?</DialogTitle>
          <DialogDescription>
            {row && `All expired batches of ${row.name} (${formatQty(row.unit, row.expiredQty)}) go to 0. This is recorded in Movements.`}
          </DialogDescription>
        </DialogHeader>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <LoadingButton variant="destructive" isLoading={writeOff.isPending} loadingText="Writing off…" onClick={confirm}>
            Write off
          </LoadingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
