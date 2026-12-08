'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { Pencil } from 'lucide-react';
import type { BranchRow, BranchStatus } from '@/types/branch';
import { DataTableColumnHeader } from '@/components/data-table/data-table-column-header';
import { Button } from '@/components/ui/button';

const STATUS: Record<BranchStatus, { label: string; cls: string }> = {
  active: { label: 'Active', cls: 'bg-green-50 text-green-800' },
  paused: { label: 'Paused', cls: 'bg-amber-50 text-amber-900' },
  closed: { label: 'Closed', cls: 'bg-stone-100 text-stone-700' },
};

const yesNo = (v: boolean) => (v ? 'Yes' : 'No');

/** Table columns for the Branches list. `onEdit` is left out when the user may not edit. */
export function branchColumns(onEdit?: (branch: BranchRow) => void): ColumnDef<BranchRow>[] {
  return [
    {
      accessorKey: 'code',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Code" />,
      cell: ({ row }) => <span className="font-mono">{row.original.code}</span>,
    },
    {
      accessorKey: 'name',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Name" />,
    },
    {
      accessorKey: 'phone',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Phone" />,
    },
    {
      accessorKey: 'status',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Status" />,
      cell: ({ row }) => {
        const status = STATUS[row.original.status];
        return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${status.cls}`}>{status.label}</span>;
      },
    },
    {
      id: 'delivery',
      accessorFn: (branch) => yesNo(branch.deliveryEnabled),
      header: ({ column }) => <DataTableColumnHeader column={column} title="Delivery" />,
    },
    {
      id: 'pickup',
      accessorFn: (branch) => yesNo(branch.pickupEnabled),
      header: ({ column }) => <DataTableColumnHeader column={column} title="Pickup" />,
    },
    {
      id: 'edit',
      header: '',
      enableSorting: false,
      cell: ({ row }) =>
        onEdit ? (
          <div className="text-right">
            <Button variant="outline" size="icon" aria-label={`Edit ${row.original.name}`} onClick={() => onEdit(row.original)}>
              <Pencil />
            </Button>
          </div>
        ) : null,
    },
  ];
}
