import { redirect } from 'next/navigation';
import { DashboardLayout } from '@/app/internal/_components/dashboard-layout';
import { DispatchBoard } from '@/app/internal/delivery/dispatch/_components/dispatch-board';
import { DEFAULT_DISPATCH_RULE, DEFAULT_MAX_ACTIVE } from '@/components/delivery/ranking';
import { listZoneBranches } from '@/services/delivery-zones';
import { listOrders } from '@/services/orders';
import { listRiders } from '@/services/riders';
import { listSettings } from '@/services/settings';
import { can } from '@/lib/rbac/can';
import { branchWhere } from '@/lib/rbac/branch';
import { requireInternal } from '@/lib/auth/session';

export default async function DispatchPage() {
  const actor = await requireInternal();

  if (!(await can(actor, 'riders', 'read')) || !(await can(actor, 'orders', 'read'))) redirect('/unauthorized');

  const scope = branchWhere(actor).branchId;
  const [orders, riders, zoneBranches, canUpdate] = await Promise.all([
    listOrders(actor, { branchId: scope }),
    listRiders(scope),
    listZoneBranches(actor),
    can(actor, 'orders', 'update'),
  ]);
  const branches = await Promise.all(
    zoneBranches.map(async ({ id, name, lat, lng }) => {
      const { settings } = await listSettings(actor, id);
      const value = (key: string) => settings.find((s) => s.key === key)?.effective;
      return {
        id, name, lat, lng,
        rule: String(value('dispatchRule') ?? DEFAULT_DISPATCH_RULE),
        max: Number(value('maxActiveOrders')) || DEFAULT_MAX_ACTIVE,
        limit: Number(value('meatMaxDeliveryMins')) || 60,
      };
    }),
  );

  return (
    <DashboardLayout title="Dispatch" eyebrow="Delivery" hideBranch>
      <DispatchBoard orders={orders} riders={riders} branches={branches} canUpdate={canUpdate} />
    </DashboardLayout>
  );
}
