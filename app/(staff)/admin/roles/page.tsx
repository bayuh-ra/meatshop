import { DashboardLayout } from '@/app/(staff)/_components/dashboard-layout';
import { AccessTabs } from '@/app/(staff)/admin/_components/access-tabs';
import { RolesManager } from '@/app/(staff)/admin/roles/_components/roles-manager';
import { listRoles } from '@/services/access/roles';
import { can } from '@/lib/rbac/can';
import { requireInternal } from '@/lib/auth/session';

export default async function RolesPage() {
  const actor = await requireInternal();

  if (!(await can(actor, 'roles', 'read'))) {
    return (
      <DashboardLayout title="Roles" eyebrow="Administration" hideBranch>
        <AccessTabs actor={actor} active="roles" />
        <p className="rounded-lg border border-[#e8ddd4] bg-white p-6 text-sm text-[#5b4f4b]">You do not have permission to view roles.</p>
      </DashboardLayout>
    );
  }

  const [roles, canCreate, canUpdate, canDelete] = await Promise.all([
    listRoles(actor),
    can(actor, 'roles', 'create'),
    can(actor, 'roles', 'update'),
    can(actor, 'roles', 'delete'),
  ]);

  return (
    <DashboardLayout title="Roles" eyebrow="Administration" hideBranch>
      <AccessTabs actor={actor} active="roles" />
      <RolesManager roles={roles} perms={{ create: canCreate, update: canUpdate, delete: canDelete }} />
    </DashboardLayout>
  );
}
