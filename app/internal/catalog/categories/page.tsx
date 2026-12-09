import { redirect } from 'next/navigation';
import { DashboardLayout } from '@/app/internal/_components/dashboard-layout';
import { CategoriesManager } from '@/app/internal/catalog/categories/_components/categories-manager';
import { listCategories } from '@/services/categories';
import { can } from '@/lib/rbac/can';
import { requireInternal } from '@/lib/auth/session';

export default async function CategoriesPage() {
  const actor = await requireInternal();

  if (!(await can(actor, 'categories', 'read'))) redirect('/unauthorized');

  const [categories, canCreate, canUpdate, canDelete] = await Promise.all([
    listCategories(),
    can(actor, 'categories', 'create'),
    can(actor, 'categories', 'update'),
    can(actor, 'categories', 'delete'),
  ]);

  return (
    <DashboardLayout title="Categories" eyebrow="Catalog & Stock" hideBranch>
      <CategoriesManager categories={categories} perms={{ create: canCreate, update: canUpdate, delete: canDelete }} />
    </DashboardLayout>
  );
}
