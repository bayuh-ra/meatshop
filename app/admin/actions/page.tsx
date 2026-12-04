import { DashboardLayout } from '@/src/components/layout/DashboardLayout';
import { AccessTabs } from '@/src/components/admin/AccessTabs';
import { ActionsManager } from '@/src/components/admin/ActionsManager';
import { listActions } from '@/src/server/access/actions';
import { can } from '@/src/server/authz/can';
import { requireInternal } from '@/src/server/auth/session';

export default async function ActionsPage() {
  const actor = await requireInternal();

  if (!(await can(actor, 'roles', 'read'))) {
    return (
      <DashboardLayout title="Actions" eyebrow="Administration" hideBranch>
        <AccessTabs actor={actor} active="actions" />
        <p className="rounded-lg border border-[#e8ddd4] bg-white p-6 text-sm text-[#5b4f4b]">You do not have permission to view actions.</p>
      </DashboardLayout>
    );
  }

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
