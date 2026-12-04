import { DashboardLayout } from '@/app/(staff)/_components/dashboard-layout';
import { AccessTabs } from '@/app/(staff)/admin/_components/access-tabs';
import { PermissionsGrid } from '@/app/(staff)/admin/permissions/_components/permissions-grid';
import { getPermissionGrid } from '@/services/access/permissions';
import { can } from '@/lib/rbac/can';
import { requireInternal } from '@/lib/auth/session';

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
