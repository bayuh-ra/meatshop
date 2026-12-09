'use client';

// Branches master data: list, add and edit (saved in the database).

import { useMemo } from 'react';
import { Plus } from 'lucide-react';
import type { BranchRow } from '@/types/branch';
import { useBranches } from '@/hooks/use-branches';
import { useDataTableClient } from '@/hooks/use-data-table-client';
import { useFormDialog } from '@/hooks/use-form-dialog';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableSearch } from '@/components/data-table/data-table-search';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { branchColumns } from './columns';
import { BranchForm } from './branch-form';

type Props = {
  branches: BranchRow[];
  perms: { create: boolean; update: boolean };
};

export function BranchesManager({ branches: initial, perms }: Props) {
  const { data: branches = [] } = useBranches(initial);
  const dialog = useFormDialog<BranchRow>();

  const columns = useMemo(() => branchColumns(perms.update ? dialog.open : undefined), [perms.update, dialog.open]);
  const { table, globalFilter, setGlobalFilter } = useDataTableClient({ data: branches, columns });

  return (
    <div className="min-w-0">
      <PageHeader
        eyebrow={`${branches.length} branches`}
        title="Branches"
        description="Staff are assigned to a branch. To stop using a branch, set its status to Closed (branches are never deleted, because orders and staff refer to them)."
        action={
          perms.create && (
            <Button onClick={() => dialog.open()}>
              <Plus /> Add branch
            </Button>
          )
        }
      />

      <DataTable
        table={table}
        emptyText="No branches yet. Add your first branch."
        toolbar={<DataTableSearch value={globalFilter} onChange={setGlobalFilter} placeholder="Search branches" />}
      />

      <BranchForm isOpen={dialog.isOpen} branch={dialog.record} onClose={dialog.close} />
    </div>
  );
}
