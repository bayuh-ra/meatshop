import { redirect } from 'next/navigation';
import { DashboardLayout } from '@/app/internal/_components/dashboard-layout';
import { SettingsManager } from '@/app/internal/admin/settings/_components/settings-manager';
import { listBranches } from '@/services/branches';
import { can } from '@/lib/rbac/can';
import { requireInternal } from '@/lib/auth/session';

export default async function SettingsPage() {
  const actor = await requireInternal();
  if (!(await can(actor, 'settings', 'read'))) redirect('/unauthorized');

  const canEdit = await can(actor, 'settings', 'update');
  // Storage locations (code LOC-…) are not places a shopper's settings apply, so only real branches get overrides.
  const branches = (await listBranches())
    .filter((b) => !b.code?.startsWith('LOC-'))
    .map((b) => ({ id: b.id, name: b.name }));

  return (
    <DashboardLayout title="Settings" eyebrow="Administration" hideBranch>
      <SettingsManager branches={branches} canEdit={canEdit} />
    </DashboardLayout>
  );
}
