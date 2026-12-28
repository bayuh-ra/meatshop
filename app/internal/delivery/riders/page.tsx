import { redirect } from 'next/navigation';
import { DashboardLayout } from '@/app/internal/_components/dashboard-layout';
import { RidersManager } from '@/app/internal/delivery/riders/_components/riders-manager';
import { listZoneBranches } from '@/services/delivery-zones';
import { listRiders } from '@/services/riders';
import { can } from '@/lib/rbac/can';
import { branchWhere } from '@/lib/rbac/branch';
import { requireInternal } from '@/lib/auth/session';

export default async function RidersPage() {
  const actor = await requireInternal();

  if (!(await can(actor, 'riders', 'read'))) redirect('/unauthorized');

  const [riders, branches, canCreate, canUpdate, canRemit, canReport] = await Promise.all([
    listRiders(branchWhere(actor).branchId),
    listZoneBranches(actor),
    can(actor, 'riders', 'create'),
    can(actor, 'riders', 'update'),
    can(actor, 'cod', 'remit'),
    can(actor, 'reports', 'read'),
  ]);

  return (
    <DashboardLayout title="Riders" eyebrow="Delivery" hideBranch>
      <RidersManager riders={riders} branches={branches.map(({ id, name }) => ({ id, name }))} perms={{ create: canCreate, update: canUpdate, remit: canRemit, cash: canReport || canRemit }} />
    </DashboardLayout>
  );
}
