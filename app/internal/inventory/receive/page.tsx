import { redirect } from 'next/navigation';
import { DashboardLayout } from '@/app/internal/_components/dashboard-layout';
import { defaultBranchId, listInventoryBranches, listStockLevels } from '@/services/inventory/levels';
import { listActiveSuppliers } from '@/services/inventory/receiving';
import { can } from '@/lib/rbac/can';
import { requireInternal } from '@/lib/auth/session';
import { ReceiveForm } from './_components/receive-form';

// Receive stock for one branch (?branch=): needs inventory read and create.
export default async function ReceiveStockPage({ searchParams }: { searchParams: Promise<{ branch?: string }> }) {
  const actor = await requireInternal();
  const [read, create] = await Promise.all([can(actor, 'inventory', 'read'), can(actor, 'inventory', 'create')]);
  if (!read || !create) redirect('/unauthorized');

  const [branches, { branch: wanted }] = await Promise.all([listInventoryBranches(actor), searchParams]);
  // An unknown branch goes back to the list, so stock never lands in a branch nobody picked.
  const branch = branches.find((b) => b.id === (wanted ?? defaultBranchId(branches)));
  if (!branch) redirect('/internal/inventory?tab=receiving');
  const [products, suppliers] = await Promise.all([listStockLevels(actor, branch.id), listActiveSuppliers()]);

  return (
    <DashboardLayout
      title="Receive stock"
      crumbs={[{ label: 'Inventory', href: `/internal/inventory?tab=receiving&branch=${branch.id}` }, { label: 'Receive stock' }]}
      hideBranch
    >
      <ReceiveForm key={branch.id} branch={branch} products={products} suppliers={suppliers} />
    </DashboardLayout>
  );
}
