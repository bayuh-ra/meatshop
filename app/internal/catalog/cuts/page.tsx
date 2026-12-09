import { redirect } from 'next/navigation';
import { DashboardLayout } from '@/app/internal/_components/dashboard-layout';
import { CutsManager } from '@/app/internal/catalog/cuts/_components/cuts-manager';
import { listCuts } from '@/services/cuts';
import { listCategories } from '@/services/categories';
import { can } from '@/lib/rbac/can';
import { requireInternal } from '@/lib/auth/session';

// Cuts are part of the product catalog, so they use the `products` permission.
export default async function CutsPage() {
  const actor = await requireInternal();

  if (!(await can(actor, 'products', 'read'))) redirect('/unauthorized');

  const [cuts, categories, canCreate, canUpdate, canDelete] = await Promise.all([
    listCuts(),
    listCategories(),
    can(actor, 'products', 'create'),
    can(actor, 'products', 'update'),
    can(actor, 'products', 'delete'),
  ]);

  return (
    <DashboardLayout title="Cuts & prep options" eyebrow="Catalog & Stock" hideBranch>
      <CutsManager cuts={cuts} categories={categories} perms={{ create: canCreate, update: canUpdate, delete: canDelete }} />
    </DashboardLayout>
  );
}
