'use client';

import type { ColumnDef } from '@tanstack/react-table';
import type { CustomerRow, CustomerStatus } from '@/types/customer';
import { DataTableColumnHeader } from '@/components/data-table/data-table-column-header';

export const STATUS: Record<CustomerStatus, { label: string; cls: string }> = {
  active: { label: 'Active', cls: 'bg-green-50 text-green-800' },
  suspended: { label: 'Suspended', cls: 'bg-amber-50 text-amber-800' },
  deactivated: { label: 'Deactivated', cls: 'bg-stone-100 text-stone-700' },
};

export const peso = (cents: number) => `₱${(cents / 100).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const fullName = (c: Pick<CustomerRow, 'firstName' | 'lastName'>) => `${c.firstName} ${c.lastName}`.trim();
export const joined = (iso: string) => new Date(iso).toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' });

export function StatusPill({ status }: { status: CustomerStatus }) {
  const s = STATUS[status];
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${s.cls}`}>{s.label}</span>;
}

/** Table columns for the Customers list. */
export function customerColumns(): ColumnDef<CustomerRow>[] {
  return [
    {
      id: 'name',
      accessorFn: (c) => fullName(c),
      header: ({ column }) => <DataTableColumnHeader column={column} title="Name" />,
      cell: ({ row }) => <span className="font-medium">{fullName(row.original)}</span>,
    },
    {
      accessorKey: 'username',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Username" />,
      cell: ({ row }) => row.original.username ?? '—',
    },
    { accessorKey: 'email', header: ({ column }) => <DataTableColumnHeader column={column} title="Email" /> },
    { accessorKey: 'mobile', header: ({ column }) => <DataTableColumnHeader column={column} title="Mobile" /> },
    {
      accessorKey: 'status',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Status" />,
      cell: ({ row }) => <StatusPill status={row.original.status} />,
    },
    {
      accessorKey: 'createdAt',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Joined" />,
      cell: ({ row }) => joined(row.original.createdAt),
      enableGlobalFilter: false,
    },
    {
      id: 'addresses',
      accessorFn: (c) => c.addresses.length,
      header: ({ column }) => <DataTableColumnHeader column={column} title="Addresses" />,
      enableGlobalFilter: false,
    },
    {
      accessorKey: 'walletBalanceCents',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Wallet" />,
      cell: ({ row }) => peso(row.original.walletBalanceCents),
      enableGlobalFilter: false,
    },
    {
      accessorKey: 'ordersCount',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Orders" />,
      enableGlobalFilter: false,
    },
  ];
}
