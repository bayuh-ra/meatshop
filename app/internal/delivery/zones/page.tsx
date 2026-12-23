import { redirect } from 'next/navigation';
import { DashboardLayout } from '@/app/internal/_components/dashboard-layout';
import { ZonesManager } from '@/app/internal/delivery/zones/_components/zones-manager';
import { listDeliveryZones, listZoneBranches } from '@/services/delivery-zones';
import { can } from '@/lib/rbac/can';
import { branchWhere } from '@/lib/rbac/branch';
import { requireInternal } from '@/lib/auth/session';

export default async function DeliveryZonesPage() {
  const actor = await requireInternal();

  if (!(await can(actor, 'delivery_zones', 'read'))) redirect('/unauthorized');

  const [zones, branches, canCreate, canUpdate] = await Promise.all([
    listDeliveryZones(branchWhere(actor).branchId),
    listZoneBranches(actor),
    can(actor, 'delivery_zones', 'create'),
    can(actor, 'delivery_zones', 'update'),
  ]);

  return (
    <DashboardLayout title="Zones & fees" eyebrow="Delivery" hideBranch>
      <ZonesManager zones={zones} branches={branches} perms={{ create: canCreate, update: canUpdate }} />
    </DashboardLayout>
  );
}
