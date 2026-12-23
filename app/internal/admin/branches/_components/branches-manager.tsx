'use client';

// Branches master data: list, add and edit (saved in the database).

import { useMemo } from 'react';
import { Plus, Warehouse } from 'lucide-react';
import type { BranchRow } from '@/types/branch';
import { useBranches } from '@/hooks/use-branches';
import { useDataTableClient } from '@/hooks/use-data-table-client';
import { useFormDialog } from '@/hooks/use-form-dialog';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableSearch } from '@/components/data-table/data-table-search';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { AddressForm } from './address-form';
import { branchColumns } from './columns';
import { BranchForm } from './branch-form';
import { HoursForm } from './hours-form';
import { LocationForm } from './location-form';

type Props = {
  branches: BranchRow[];
  perms: { create: boolean; update: boolean };
};

export function BranchesManager({ branches: initial, perms }: Props) {
  const { data: branches = [] } = useBranches(initial);
  const dialog = useFormDialog<BranchRow>();
  const locationDialog = useFormDialog<BranchRow>();
  const hoursDialog = useFormDialog<BranchRow>();
  const addressDialog = useFormDialog<BranchRow>();

  const { open: openBranch } = dialog;
  const { open: openLocation } = locationDialog;
  const { open: openHours } = hoursDialog;
  const { open: openAddress } = addressDialog;
  const columns = useMemo(
    () => branchColumns(perms.update ? (b) => (b.type === 'storage' ? openLocation(b) : openBranch(b)) : undefined, perms.update ? openHours : undefined, perms.update ? openAddress : undefined),
    [perms.update, openBranch, openLocation, openHours, openAddress],
  );
  const locations = branches.filter((b) => b.type === 'storage').length;
  const { table, globalFilter, setGlobalFilter } = useDataTableClient({ data: branches, columns });

  return (
    <div className="min-w-0">
      <PageHeader
        eyebrow={`${branches.length - locations} branches · ${locations} ${locations === 1 ? 'location' : 'locations'}`}
        title="Branches"
        description="Staff are assigned to a branch. A location, such as a warehouse, only holds stock: receive, count and transfer there, but customers never see it. To stop using a branch, set its status to Closed (branches are never deleted, because orders and staff refer to them)."
        action={
          perms.create && (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => locationDialog.open()}>
                <Warehouse /> Add location
              </Button>
              <Button onClick={() => dialog.open()}>
                <Plus /> Add branch
              </Button>
            </div>
          )
        }
      />

      <DataTable
        table={table}
        emptyText="No branches yet. Add your first branch."
        toolbar={<DataTableSearch value={globalFilter} onChange={setGlobalFilter} placeholder="Search branches" />}
      />

      <BranchForm isOpen={dialog.isOpen} branch={dialog.record} onClose={dialog.close} />
      <HoursForm isOpen={hoursDialog.isOpen} branch={hoursDialog.record} onClose={hoursDialog.close} />
      <AddressForm isOpen={addressDialog.isOpen} branch={addressDialog.record} onClose={addressDialog.close} />
      <LocationForm isOpen={locationDialog.isOpen} location={locationDialog.record} onClose={locationDialog.close} />
    </div>
  );
}
