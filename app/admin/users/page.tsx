import { DashboardLayout } from '@/src/components/layout/DashboardLayout';
import { AccessTabs } from '@/src/components/admin/AccessTabs';
import { UsersManager } from '@/src/components/admin/UsersManager';
import { getUserFormOptions, listInternalUsers } from '@/src/server/access/users';
import { can } from '@/src/server/authz/can';
import { requireInternal } from '@/src/server/auth/session';

export default async function UsersPage() {
  const actor = await requireInternal();

  if (!(await can(actor, 'users', 'read'))) {
    return (
      <DashboardLayout title="Users" eyebrow="Administration" hideBranch>
        <AccessTabs actor={actor} active="users" />
        <p className="rounded-lg border border-[#e8ddd4] bg-white p-6 text-sm text-[#5b4f4b]">You do not have permission to view users.</p>
      </DashboardLayout>
    );
  }

  const [users, options, canCreate, canUpdate, canDelete] = await Promise.all([
    listInternalUsers(actor),
    getUserFormOptions(actor),
    can(actor, 'users', 'create'),
    can(actor, 'users', 'update'),
    can(actor, 'users', 'delete'),
  ]);

  return (
    <DashboardLayout title="Users" eyebrow="Administration" hideBranch>
      <AccessTabs actor={actor} active="users" />
      <UsersManager
        actor={{ id: actor.id, userType: actor.userType, branchId: actor.branchId }}
        users={users}
        roles={options.roles}
        branches={options.branches}
        perms={{ create: canCreate, update: canUpdate, delete: canDelete }}
      />
    </DashboardLayout>
  );
}
