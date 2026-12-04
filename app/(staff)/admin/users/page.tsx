import { DashboardLayout } from '@/app/(staff)/_components/dashboard-layout';
import { AccessTabs } from '@/app/(staff)/admin/_components/access-tabs';
import { UsersManager } from '@/app/(staff)/admin/users/_components/users-manager';
import { getUserFormOptions, listInternalUsers } from '@/services/access/users';
import { can } from '@/lib/rbac/can';
import { requireInternal } from '@/lib/auth/session';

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
