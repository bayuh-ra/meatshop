import { redirect } from 'next/navigation';
import { DashboardLayout } from '@/app/internal/_components/dashboard-layout';
import { ProductsManager } from '@/app/internal/catalog/products/_components/products-manager';
import { listProducts } from '@/services/products';
import { getLastImport } from '@/services/product-import';
import { listCategories } from '@/services/categories';
import { listCuts } from '@/services/cuts';
import { can } from '@/lib/rbac/can';
import { requireInternal } from '@/lib/auth/session';

// Product managers (products) get the full screen; branch staff (branch_products) get the list and their own online switch.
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

  const [products, lastImport, categories, cuts] = await Promise.all([
    listProducts(actor),
    getLastImport(),
    read ? listCategories() : Promise.resolve([]),
    read ? listCuts() : Promise.resolve([]),
  ]);

  return (
    <DashboardLayout title="Products" eyebrow="Catalog & Stock" hideBranch>
      <ProductsManager
        products={products}
        lastImport={lastImport}
        categories={categories}
        cuts={cuts}
        perms={{ edit: read && update, import: create && update, switchOnline, catalogTabs: read }}
      />
    </DashboardLayout>
  );
}
