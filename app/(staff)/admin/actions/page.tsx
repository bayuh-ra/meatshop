import { DashboardLayout } from '@/app/(staff)/_components/dashboard-layout';
import { AccessTabs } from '@/app/(staff)/admin/_components/access-tabs';
import { ActionsManager } from '@/app/(staff)/admin/actions/_components/actions-manager';
import { listActions } from '@/services/access/actions';
import { can } from '@/lib/rbac/can';
import { requireInternal } from '@/lib/auth/session';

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
