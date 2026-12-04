import { redirect } from 'next/navigation';
import { DashboardLayout } from '@/app/(protected)/_components/dashboard-layout';
import { AccessTabs } from '@/app/(protected)/admin/_components/access-tabs';
import { PermissionsGrid } from '@/app/(protected)/admin/permissions/_components/permissions-grid';
import { getPermissionGrid } from '@/services/access/permissions';
import { can } from '@/lib/rbac/can';
import { requireInternal } from '@/lib/auth/session';

export default async function PermissionsPage() {
  const actor = await requireInternal();

  if (!(await can(actor, 'roles', 'read'))) redirect('/unauthorized');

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
