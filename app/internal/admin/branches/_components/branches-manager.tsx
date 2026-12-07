'use client';

// Branches master data: list, add and edit (saved in the database). Same pattern as the Actions screen.

import { useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { Pencil, Plus } from 'lucide-react';
import type { BranchRow, BranchStatus } from '@/types/branch';
import { useBranches } from '@/hooks/use-branches';
import { useDataTableClient } from '@/hooks/use-data-table-client';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableColumnHeader } from '@/components/data-table/data-table-column-header';
import { DataTableSearch } from '@/components/data-table/data-table-search';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { BranchForm } from './branch-form';

const OSWALD = { fontFamily: 'var(--font-oswald), Oswald, sans-serif' };

const STATUS: Record<BranchStatus, { label: string; cls: string }> = {
  active: { label: 'Active', cls: 'bg-green-50 text-green-800' },
  paused: { label: 'Paused', cls: 'bg-amber-50 text-amber-900' },
  closed: { label: 'Closed', cls: 'bg-stone-100 text-stone-700' },
};
const yesNo = (v: boolean) => (v ? 'Yes' : 'No');

type Editing = { mode: 'add' } | { mode: 'edit'; branch: BranchRow } | null;

export function BranchesManager({ branches: initial, perms }: { branches: BranchRow[]; perms: { create: boolean; update: boolean } }) {
  const { data: branches = [] } = useBranches(initial);
  const [editing, setEditing] = useState<Editing>(null);

  const columns = useMemo<ColumnDef<BranchRow>[]>(() => [
    { accessorKey: 'code', header: ({ column }) => <DataTableColumnHeader column={column} title="Code" />, cell: ({ row }) => <span className="font-mono">{row.original.code}</span> },
    { accessorKey: 'name', header: ({ column }) => <DataTableColumnHeader column={column} title="Name" /> },
    { accessorKey: 'phone', header: ({ column }) => <DataTableColumnHeader column={column} title="Phone" /> },
    {
      accessorKey: 'status',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Status" />,
      cell: ({ row }) => {
        const s = STATUS[row.original.status];
        return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${s.cls}`}>{s.label}</span>;
      },
    },
    { id: 'delivery', accessorFn: (b) => yesNo(b.deliveryEnabled), header: ({ column }) => <DataTableColumnHeader column={column} title="Delivery" /> },
    { id: 'pickup', accessorFn: (b) => yesNo(b.pickupEnabled), header: ({ column }) => <DataTableColumnHeader column={column} title="Pickup" /> },
    {
      id: 'edit',
      enableSorting: false,
      header: '',
      cell: ({ row }) =>
        perms.update ? (
          <div className="text-right">
            <Button variant="outline" size="icon" aria-label={`Edit ${row.original.name}`} onClick={() => setEditing({ mode: 'edit', branch: row.original })}>
              <Pencil />
            </Button>
          </div>
        ) : null,
    },
  ], [perms.update]);

  const { table, globalFilter, setGlobalFilter } = useDataTableClient({ data: branches, columns });
  const open = editing !== null;

  return (
    <div className="min-w-0">
      <p className="text-xs md:text-sm font-semibold uppercase tracking-[0.12em] text-[#ae754d]">{branches.length} branches</p>
      <div className="mt-1 mb-2 flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-4xl md:text-5xl font-bold uppercase leading-none text-[#2a2322]" style={OSWALD}>Branches</h1>
        {perms.create && (
          <Button onClick={() => setEditing({ mode: 'add' })} className="bg-[#c8151d] hover:bg-[#a3111a]"><Plus /> Add branch</Button>
        )}
      </div>
      <p className="mb-5 max-w-2xl text-sm text-[#5b4f4b]">Staff are assigned to a branch. To stop using a branch, set its status to Closed (branches are never deleted, because orders and staff refer to them).</p>

      <DataTable table={table} emptyText="No branches yet. Add your first branch." toolbar={<DataTableSearch value={globalFilter} onChange={setGlobalFilter} placeholder="Search branches" />} />

      <Dialog open={open} onOpenChange={(o) => { if (!o) setEditing(null); }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing?.mode === 'edit' ? `Edit ${editing.branch.name}` : 'Add branch'}</DialogTitle>
            <DialogDescription>Fields marked * are required.</DialogDescription>
          </DialogHeader>
          {editing && (
            <BranchForm key={editing.mode === 'edit' ? editing.branch.id : 'new'} branch={editing.mode === 'edit' ? editing.branch : undefined} onDone={() => setEditing(null)} />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
