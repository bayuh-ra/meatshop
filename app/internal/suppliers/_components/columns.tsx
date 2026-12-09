'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { Pencil } from 'lucide-react';
import type { SupplierRow, SupplierStatus } from '@/types/supplier';
import { DataTableColumnHeader } from '@/components/data-table/data-table-column-header';
import { Button } from '@/components/ui/button';

const STATUS: Record<SupplierStatus, { label: string; cls: string }> = {
  active: { label: 'Active', cls: 'bg-green-50 text-green-800' },
  inactive: { label: 'Inactive', cls: 'bg-stone-100 text-stone-700' },
};

/** Table columns for the Suppliers list. `onEdit` is left out when the user may not edit. */
export function supplierColumns(onEdit?: (supplier: SupplierRow) => void): ColumnDef<SupplierRow>[] {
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
      accessorKey: 'contactPerson',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Contact" />,
      cell: ({ row }) => row.original.contactPerson ?? '—',
    },
    {
      accessorKey: 'phone',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Tel No." />,
      cell: ({ row }) => row.original.phone ?? '—',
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
