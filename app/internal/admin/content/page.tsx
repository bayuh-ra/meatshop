import { redirect } from 'next/navigation';
import { DashboardLayout } from '@/app/internal/_components/dashboard-layout';
import { ContentTabs } from '@/app/internal/admin/content/_components/content-tabs';
import { listBanners } from '@/services/banners';
import { listPages } from '@/services/pages';
import { listBranches } from '@/services/branches';
import { can } from '@/lib/rbac/can';
import { requireInternal } from '@/lib/auth/session';

export default async function ContentPage() {
  const actor = await requireInternal();
  if (!(await can(actor, 'content', 'read'))) redirect('/unauthorized');

  const [banners, pages, branchRows, canEdit] = await Promise.all([
    listBanners(actor),
    listPages(actor),
    listBranches(),
    can(actor, 'content', 'update'),
  ]);
  // Storage locations (code LOC-…) are not shopper-facing branches, so banners only target real branches.
  const branches = branchRows.filter((b) => !b.code?.startsWith('LOC-')).map((b) => ({ id: b.id, name: b.name }));

  return (
    <DashboardLayout title="App Content & Branding" eyebrow="Administration" hideBranch>
      <ContentTabs banners={banners} pages={pages} branches={branches} canEdit={canEdit} />
    </DashboardLayout>
  );
}
