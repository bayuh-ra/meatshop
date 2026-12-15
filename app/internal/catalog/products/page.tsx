import { redirect } from 'next/navigation';
import { DashboardLayout } from '@/app/internal/_components/dashboard-layout';
import { ProductsManager } from '@/app/internal/catalog/products/_components/products-manager';
import { listProducts, listSellingBranches } from '@/services/products';
import { getLastImport } from '@/services/product-import';
import { listCategories } from '@/services/categories';
import { can } from '@/lib/rbac/can';
import { requireInternal } from '@/lib/auth/session';

// Product managers (products) can add and import; branch staff (branch_products) get the list and their own online switch.
export default async function ProductsPage() {
  const actor = await requireInternal();
  const [read, branchRead, create, update, switchOnline] = await Promise.all([
    can(actor, 'products', 'read'),
    can(actor, 'branch_products', 'read'),
    can(actor, 'products', 'create'),
    can(actor, 'products', 'update'),
    can(actor, 'branch_products', 'update'),
  ]);
  if (!read && !branchRead) redirect('/unauthorized');

  const [products, lastImport, categories, branches] = await Promise.all([
    listProducts(actor),
    getLastImport(),
    listCategories(),
    listSellingBranches(actor),
  ]);

  return (
    <DashboardLayout title="Products" eyebrow="Catalog & Stock" hideBranch>
      <ProductsManager
        products={products}
        lastImport={lastImport}
        categories={categories}
        branches={branches}
        perms={{ edit: read && update, create: read && create, switchOnline, catalogTabs: read }}
      />
    </DashboardLayout>
  );
}
