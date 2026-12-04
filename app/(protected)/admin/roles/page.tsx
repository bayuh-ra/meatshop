import { redirect } from 'next/navigation';
import { DashboardLayout } from '@/app/(protected)/_components/dashboard-layout';
import { AccessTabs } from '@/app/(protected)/admin/_components/access-tabs';
import { RolesManager } from '@/app/(protected)/admin/roles/_components/roles-manager';
import { listRoles } from '@/services/access/roles';
import { can } from '@/lib/rbac/can';
import { requireInternal } from '@/lib/auth/session';

export default async function RolesPage() {
  const actor = await requireInternal();

  if (!(await can(actor, 'roles', 'read'))) redirect('/unauthorized');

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
