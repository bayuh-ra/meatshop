import { redirect } from 'next/navigation';
import { DashboardLayout } from '@/app/(protected)/_components/dashboard-layout';
import { AccessTabs } from '@/app/(protected)/admin/_components/access-tabs';
import { ActionsManager } from '@/app/(protected)/admin/actions/_components/actions-manager';
import { listActions } from '@/services/access/actions';
import { can } from '@/lib/rbac/can';
import { requireInternal } from '@/lib/auth/session';

export default async function ActionsPage() {
  const actor = await requireInternal();

  if (!(await can(actor, 'roles', 'read'))) redirect('/unauthorized');

  const [actions, canCreate, canDelete] = await Promise.all([
    listActions(),
    can(actor, 'roles', 'create'),
    can(actor, 'roles', 'delete'),
  ]);

  return (
    <DashboardLayout title="Actions" eyebrow="Administration" hideBranch>
      <AccessTabs actor={actor} active="actions" />
      <ActionsManager actions={actions} perms={{ create: canCreate, delete: canDelete }} />
    </DashboardLayout>
  );
}
