import { DashboardLayout } from '@/src/components/layout/DashboardLayout';
import { AccessTabs } from '@/src/components/admin/AccessTabs';
import { RolesManager } from '@/src/components/admin/RolesManager';
import { listRoles } from '@/src/server/access/roles';
import { can } from '@/src/server/authz/can';
import { requireInternal } from '@/src/server/auth/session';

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
