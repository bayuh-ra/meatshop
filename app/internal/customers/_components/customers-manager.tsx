'use client';

// Customers: view, search, export and suspend / reactivate (saved in the database).

import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import type { CustomerRow, CustomerStatus } from '@/types/customer';
import { useCustomers } from '@/hooks/use-customers';
import { useDataTableClient } from '@/hooks/use-data-table-client';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableSearch } from '@/components/data-table/data-table-search';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { toCsv } from '@/lib/csv';
import { cn } from '@/lib/utils';
import { CustomerProfile } from './customer-profile';
import { STATUS, customerColumns, fullName, peso } from './columns';

type Filter = 'all' | CustomerStatus;
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'suspended', label: 'Suspended' },
  { key: 'deactivated', label: 'Deactivated' },
];

function downloadCsv(filename: string, rows: string[][]) {
  const csv = toCsv(rows);
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function CustomersManager({ customers: initial, perms }: { customers: CustomerRow[]; perms: { update: boolean } }) {
  const { data: customers = [] } = useCustomers(initial);
  const [filter, setFilter] = useState<Filter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const rows = useMemo(() => (filter === 'all' ? customers : customers.filter((c) => c.status === filter)), [customers, filter]);
  const columns = useMemo(() => customerColumns(), []);
  const { table, globalFilter, setGlobalFilter } = useDataTableClient({ data: rows, columns });

  const selected = customers.find((c) => c.id === selectedId) ?? null;
  const count = (k: Filter) => (k === 'all' ? customers.length : customers.filter((c) => c.status === k).length);

  function exportCsv() {
    const filtered = table.getFilteredRowModel().rows.map((r) => r.original);
    downloadCsv('customers.csv', [
      ['Name', 'Username', 'Email', 'Mobile', 'Status', 'Joined', 'Addresses', 'Wallet', 'Orders'],
      ...filtered.map((c) => [fullName(c), c.username ?? '', c.email, c.mobile, STATUS[c.status].label, c.createdAt.slice(0, 10), String(c.addresses.length), peso(c.walletBalanceCents), String(c.ordersCount)]),
    ]);
  }

  return (
    <div className="min-w-0">
      <PageHeader
        eyebrow={`${customers.length} customers`}
        title="Customers"
        description="Customers who registered in the app. You can suspend an account (they are logged out and cannot log in) and reactivate it later."
        action={
          <Button variant="outline" onClick={exportCsv}>
            <Download /> Export CSV
          </Button>
        }
      />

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

      <DataTable
        table={table}
        emptyText="No customers found."
        onRowClick={(c) => setSelectedId(c.id)}
        toolbar={<DataTableSearch value={globalFilter} onChange={setGlobalFilter} placeholder="Search customers" />}
      />

      <CustomerProfile customer={selected} canUpdate={perms.update} onClose={() => setSelectedId(null)} />
    </div>
  );
}
