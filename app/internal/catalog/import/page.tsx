import { redirect } from 'next/navigation';
import { DashboardLayout } from '@/app/internal/_components/dashboard-layout';
import { ImportWizard } from '@/app/internal/catalog/import/_components/import-wizard';
import { listCategories } from '@/services/categories';
import { can } from '@/lib/rbac/can';
import { requireInternal } from '@/lib/auth/session';

// Importing creates and updates products, so it needs both permissions.
export default async function ImportPage() {
  const actor = await requireInternal();
  const [canCreate, canUpdate, canCreateCategories] = await Promise.all([
    can(actor, 'products', 'create'),
    can(actor, 'products', 'update'),
    can(actor, 'categories', 'create'),
  ]);
  if (!canCreate || !canUpdate) redirect('/unauthorized');

  return (
    <DashboardLayout title="Import from iBS" eyebrow="Catalog & Stock" hideBranch>
      <ImportWizard categories={await listCategories()} canCreateCategories={canCreateCategories} />
    </DashboardLayout>
  );
}
