import { PlatformLayout } from '@/app/platform/_components/platform-layout';
import { AccountsList } from '@/app/platform/_components/accounts-list';
import { toAccountItems } from '@/app/platform/_components/account-items';
import { requirePlatformPage } from '@/components/rbac/platform-guard';
import { listSuperAdmins } from '@/services/platform/super-admins';
import { AddSuperAdmin } from './_components/add-super-admin';

// LAP IT's own platform accounts. Checked here as well as in the layout, so no data is sent to anyone else.
export default async function SuperAdminsPage() {
  const me = await requirePlatformPage();
  const rows = toAccountItems(await listSuperAdmins());
  return (
    <PlatformLayout title="Super Admins">
      <div className="flex flex-col sm:flex-row sm:items-start gap-3 mb-4">
        <p className="text-sm text-gray-500 flex-1">
          LAP IT Solutions accounts that can open this console. They log in at /platform/login. You cannot suspend your own account.
        </p>
        <AddSuperAdmin />
      </div>
      <AccountsList title="Super admin accounts" rows={rows} base="/api/admin/platform/super-admins" selfId={me.id} empty="No super admin accounts." />
    </PlatformLayout>
  );
}
