import { DashboardLayout } from '@/src/components/layout/DashboardLayout';
import { AccessTabs } from '@/src/components/admin/AccessTabs';
import { PermissionsGrid } from '@/src/components/admin/PermissionsGrid';
import { getPermissionGrid } from '@/src/server/access/permissions';
import { can } from '@/src/server/authz/can';
import { requireInternal } from '@/src/server/auth/session';

export default async function PermissionsPage() {
  const actor = await requireInternal();

  if (!(await can(actor, 'roles', 'read'))) {
    return (
      <DashboardLayout title="Permissions" eyebrow="Administration" hideBranch>
        <AccessTabs actor={actor} active="permissions" />
        <p className="rounded-lg border border-[#e8ddd4] bg-white p-6 text-sm text-[#5b4f4b]">You do not have permission to view permissions.</p>
      </DashboardLayout>
    );
  }

  const [grid, canCreate, canDelete] = await Promise.all([
    getPermissionGrid(),
    can(actor, 'roles', 'create'),
    can(actor, 'roles', 'delete'),
  ]);

  return (
    <DashboardLayout title="Permissions" eyebrow="Administration" hideBranch>
      <AccessTabs actor={actor} active="permissions" />
      <PermissionsGrid modules={grid.modules} actions={grid.actions} permissions={grid.permissions} perms={{ create: canCreate, delete: canDelete }} />
    </DashboardLayout>
  );
}
