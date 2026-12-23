import { redirect } from 'next/navigation';
import { DashboardLayout } from '@/app/internal/_components/dashboard-layout';
import { NewOrder } from '@/app/internal/orders/new/_components/new-order';
import { listBranches } from '@/services/branches';
import { listOrderCustomers } from '@/services/customers';
import { listCuts } from '@/services/cuts';
import { listDeliveryZones, listZoneBranches } from '@/services/delivery-zones';
import { listProducts } from '@/services/products';
import { branchWhere } from '@/lib/rbac/branch';
import { can } from '@/lib/rbac/can';
import { requireInternal } from '@/lib/auth/session';

export default async function NewOrderPage() {
  const actor = await requireInternal();

  if (!(await can(actor, 'orders', 'create'))) redirect('/unauthorized');

  const [zoneBranches, branches, zones, products, cuts, customers] = await Promise.all([
    listZoneBranches(actor),
    listBranches(),
    listDeliveryZones(branchWhere(actor).branchId),
    listProducts(actor),
    listCuts(),
    listOrderCustomers(),
  ]);

  return (
    <DashboardLayout title="New order" eyebrow="Orders" hideBranch bare>
      <NewOrder
        branches={zoneBranches.map((b) => ({ ...b, pickupEnabled: branches.find((x) => x.id === b.id)?.pickupEnabled ?? false }))}
        defaultBranchId={actor.branchId}
        zones={zones}
        products={products.filter((p) => p.isActive).map((p) => ({
          id: p.id, name: p.name, sku: p.sku, barcode: p.barcode, category: p.categoryName,
          soldByWeight: p.soldByWeight, photo: p.photos[0]?.url, cutOptionIds: p.cutOptionIds, weightChoicesG: p.weightChoicesG,
          branches: p.branches.filter((b) => b.isAvailable).map((b) => ({ branchId: b.branchId, priceCents: b.priceCents, onHand: b.onHand })),
        }))}
        cuts={cuts.filter((c) => c.isActive).map((c) => ({ id: c.id, name: c.name, feeType: c.feeType, feeCents: c.feeCents }))}
        customers={customers}
      />
    </DashboardLayout>
  );
}
