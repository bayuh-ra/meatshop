import { redirect } from 'next/navigation';
import { DashboardLayout } from '@/app/internal/_components/dashboard-layout';
import { defaultBranchId, listInventoryBranches, listStockLevels } from '@/services/inventory/levels';
import { listTransferBranches } from '@/services/inventory/transfers';
import { can } from '@/lib/rbac/can';
import { requireInternal } from '@/lib/auth/session';
import { TransferForm } from './_components/transfer-form';

// Send stock from, or request stock for, one branch (?mode=send|request&branch=): needs inventory read and create.
export default async function TransferStockPage({ searchParams }: { searchParams: Promise<{ mode?: string; branch?: string }> }) {
  const actor = await requireInternal();
  const [read, create] = await Promise.all([can(actor, 'inventory', 'read'), can(actor, 'inventory', 'create')]);
  if (!read || !create) redirect('/unauthorized');

  const [branches, query] = await Promise.all([listInventoryBranches(actor), searchParams]);
  // An unknown branch goes back to the list, so stock never leaves a branch nobody picked.
  const branch = branches.find((b) => b.id === (query.branch ?? defaultBranchId(branches)));
  if (!branch) redirect('/internal/inventory?tab=transfers');
  const mode = query.mode === 'request' ? 'request' : 'send';
  const title = mode === 'request' ? 'Request stock' : 'Send stock';
  const [products, others] = await Promise.all([listStockLevels(actor, branch.id), listTransferBranches()]);

  return (
    <DashboardLayout
      title={title}
      crumbs={[{ label: 'Inventory', href: `/internal/inventory?tab=transfers&branch=${branch.id}` }, { label: title }]}
      hideBranch
    >
      <TransferForm
        key={`${branch.id}-${mode}`}
        mode={mode}
        branch={branch}
        others={others.filter((b) => b.id !== branch.id)}
        products={products}
      />
    </DashboardLayout>
  );
}
