import { redirect } from 'next/navigation';
import { DashboardLayout } from '@/app/internal/_components/dashboard-layout';
import { InventoryManager } from '@/app/internal/inventory/_components/inventory-manager';
import { defaultBranchId, listInventoryBranches, listStockLevels } from '@/services/inventory/levels';
import { manilaToday } from '@/lib/manila-date';
import { can } from '@/lib/rbac/can';
import { requireInternal } from '@/lib/auth/session';

// Inventory (module inventory): read to view, update to adjust / write off / set reorder points, approve to decide
// deliveries over the approval limit.
// Admins pick a branch (?branch=, default the first active one); branch staff see only their own.
export default async function InventoryPage({ searchParams }: { searchParams: Promise<{ tab?: string; branch?: string }> }) {
  const actor = await requireInternal();
  const [read, create, update, approve] = await Promise.all([
    can(actor, 'inventory', 'read'),
    can(actor, 'inventory', 'create'),
    can(actor, 'inventory', 'update'),
    can(actor, 'inventory', 'approve'),
  ]);
  if (!read) redirect('/unauthorized');

  const [branches, { tab, branch }] = await Promise.all([listInventoryBranches(actor), searchParams]);
  const branchId = branches.some((b) => b.id === branch) ? branch! : defaultBranchId(branches);
  const rows = branchId ? await listStockLevels(actor, branchId) : [];

  return (
    <DashboardLayout title="Inventory" eyebrow="Catalog & Stock" hideBranch>
      <InventoryManager
        branches={branches}
        branchId={branchId}
        initialLevels={branchId ? { branchId, rows } : undefined}
        // The approval limit is shop-wide, so only all-branch admins change it (the API checks again).
        perms={{ create, update, approve }}
        tab={tab}
        today={manilaToday()}
      />
    </DashboardLayout>
  );
}
