import { notFound, redirect } from 'next/navigation';
import { DashboardLayout } from '@/app/internal/_components/dashboard-layout';
import { ProductDetail } from '@/app/internal/catalog/products/_components/product-detail';
import { idSchema } from '@/schema/access';
import { getProduct } from '@/services/products';
import { getStockHistory, listProductPrices } from '@/services/product-history';
import { listCategories } from '@/services/categories';
import { listCuts } from '@/services/cuts';
import { can } from '@/lib/rbac/can';
import { requireInternal } from '@/lib/auth/session';

// One product: details plus its stock, cost, price and supplier history. Each tab needs its own module's permission.
export default async function ProductPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const actor = await requireInternal();
  const [read, update, remove, branchRead, switchOnline, inventory, restock] = await Promise.all([
    can(actor, 'products', 'read'),
    can(actor, 'products', 'update'),
    can(actor, 'products', 'delete'),
    can(actor, 'branch_products', 'read'),
    can(actor, 'branch_products', 'update'),
    can(actor, 'inventory', 'read'),
    can(actor, 'inventory', 'update'),
  ]);
  if (!read && !branchRead) redirect('/unauthorized');
  const id = idSchema.safeParse((await params).id);
  if (!id.success) notFound();

  const edit = read && update;
  const [product, categories, cuts, stock, prices, { tab }] = await Promise.all([
    getProduct(actor, id.data, read),
    edit ? listCategories() : [],
    edit ? listCuts() : [],
    inventory ? getStockHistory(actor, id.data) : null,
    branchRead ? listProductPrices(actor, id.data) : null,
    searchParams,
  ]);
  if (!product) notFound();

  return (
    <DashboardLayout title={product.name} crumbs={[{ label: 'Products', href: '/internal/catalog/products' }, { label: product.name }]} hideBranch>
      <ProductDetail product={product} categories={categories} cuts={cuts} stock={stock} prices={prices} perms={{ edit, delete: edit && remove, switchOnline, restock }} tab={tab} />
    </DashboardLayout>
  );
}
