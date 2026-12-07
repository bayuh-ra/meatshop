import { redirect } from 'next/navigation';
import { DashboardLayout } from '@/app/internal/_components/dashboard-layout';
import { BranchesManager } from '@/app/internal/admin/branches/_components/branches-manager';
import { listBranches } from '@/services/branches';
import { can } from '@/lib/rbac/can';
import { requireInternal } from '@/lib/auth/session';

export default async function BranchesPage() {
  const actor = await requireInternal();

  if (!(await can(actor, 'branches', 'read'))) redirect('/unauthorized');

  const [branches, canCreate, canUpdate] = await Promise.all([
    listBranches(),
    can(actor, 'branches', 'create'),
    can(actor, 'branches', 'update'),
  ]);

  return (
    <DashboardLayout title="Branches" eyebrow="Administration" hideBranch>
      <BranchesManager branches={branches} perms={{ create: canCreate, update: canUpdate }} />
    </DashboardLayout>
  );
}
