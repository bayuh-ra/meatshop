'use client';

// Suppliers master data: list, add and edit (saved in the database).

import { useMemo } from 'react';
import { Plus } from 'lucide-react';
import type { SupplierRow } from '@/types/supplier';
import { useSuppliers } from '@/hooks/use-suppliers';
import { useDataTableClient } from '@/hooks/use-data-table-client';
import { useFormDialog } from '@/hooks/use-form-dialog';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableSearch } from '@/components/data-table/data-table-search';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { supplierColumns } from './columns';
import { SupplierForm } from './supplier-form';

type Props = {
  suppliers: SupplierRow[];
  perms: { create: boolean; update: boolean };
};

export function SuppliersManager({ suppliers: initial, perms }: Props) {
  const { data: suppliers = [] } = useSuppliers(initial);
  const dialog = useFormDialog<SupplierRow>();

  const columns = useMemo(() => supplierColumns(perms.update ? dialog.open : undefined), [perms.update, dialog.open]);
  const { table, globalFilter, setGlobalFilter } = useDataTableClient({ data: suppliers, columns });

  return (
    <div className="min-w-0">
      <PageHeader
        eyebrow={`${suppliers.length} suppliers`}
        title="Suppliers"
        description="Suppliers deliver your stock. To stop using one, set it to Inactive (suppliers are never deleted, because deliveries refer to them)."
        action={
          perms.create && (
            <Button onClick={() => dialog.open()}>
              <Plus /> Add supplier
            </Button>
          )
        }
      />

      <DataTable
        table={table}
        emptyText="No suppliers yet. Add your first supplier."
        toolbar={<DataTableSearch value={globalFilter} onChange={setGlobalFilter} placeholder="Search suppliers" />}
      />

      <SupplierForm isOpen={dialog.isOpen} supplier={dialog.record} onClose={dialog.close} />
    </div>
  );
}
