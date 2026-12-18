import { redirect } from 'next/navigation';
import { DashboardLayout } from '@/app/internal/_components/dashboard-layout';
import { PricingManager } from '@/app/internal/catalog/pricing/_components/pricing-manager';
import { listPriceGrid } from '@/services/pricing';
import { listCategories } from '@/services/categories';
import { manilaToday } from '@/lib/manila-date';
import { can } from '@/lib/rbac/can';
import { requireInternal } from '@/lib/auth/session';

// Price Lists (module branch_products): read to view, update to change prices. Branch staff see only their own branch.
export default async function PricingPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const actor = await requireInternal();
  const [read, update] = await Promise.all([can(actor, 'branch_products', 'read'), can(actor, 'branch_products', 'update')]);
  if (!read) redirect('/unauthorized');

  const [grid, categories, { tab }] = await Promise.all([listPriceGrid(actor), listCategories(), searchParams]);

  return (
    <DashboardLayout title="Price Lists" eyebrow="Catalog & Stock" hideBranch>
      <PricingManager grid={grid} categories={categories} perms={{ update }} tab={tab} today={manilaToday()} />
    </DashboardLayout>
  );
}
