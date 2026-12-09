import { PlatformLayout } from '@/app/platform/_components/platform-layout';
import { AccountsList } from '@/app/platform/_components/accounts-list';
import { requirePlatformPage } from '@/components/rbac/platform-guard';
import { listClientAdmins } from '@/services/platform/client-admins';
import { toAccountItems } from '@/app/platform/_components/account-items';

// The shop's Admin accounts, from the database. Checked here as well as in the layout, so no data is sent to anyone else.
export default async function ClientAdminsPage() {
  await requirePlatformPage();
  const rows = toAccountItems(await listClientAdmins());
  return (
    <PlatformLayout title="Client Admins">
      <p className="text-sm text-gray-500 mb-4">
        The shop&apos;s Admin accounts. Suspending one logs them out at once and blocks their login until you reactivate it.
      </p>
      <AccountsList title="Admin accounts" rows={rows} base="/api/admin/platform/client-admins" forceLogOut empty="The shop has no Admin accounts yet." />
      <p className="text-xs text-gray-400 mt-4">
        The shop manages its branch staff in Users &amp; Roles. They also lose access to any module you switch off.
      </p>
    </PlatformLayout>
  );
}
