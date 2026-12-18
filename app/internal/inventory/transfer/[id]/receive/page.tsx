import { redirect } from 'next/navigation';
import { DashboardLayout } from '@/app/internal/_components/dashboard-layout';
import { getTransfer } from '@/services/inventory/transfers';
import { can } from '@/lib/rbac/can';
import { requireInternal } from '@/lib/auth/session';
import { manilaToday } from '@/lib/manila-date';
import { ReceiveFromLocationForm } from './_components/receive-from-location-form';

// Record what arrived for a request to a location: needs inventory read and update.
export default async function ReceiveFromLocationPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireInternal();
  const [read, update] = await Promise.all([can(actor, 'inventory', 'read'), can(actor, 'inventory', 'update')]);
  if (!read || !update) redirect('/unauthorized');
  const transfer = await getTransfer(actor, (await params).id).catch(() => null);
  if (!transfer) redirect('/internal/inventory?tab=transfers');
  const back = `/internal/inventory?tab=transfers&branch=${transfer.toBranch.id}`;
  // Only an open request to a location is received here; anything else goes back to the list.
  if (transfer.fromBranch.type !== 'storage' || transfer.status !== 'requested') redirect(back);

  return (
    <DashboardLayout title="Receive" crumbs={[{ label: 'Inventory', href: back }, { label: `Receive ${transfer.number}` }]} hideBranch>
      <ReceiveFromLocationForm transfer={transfer} backHref={back} today={manilaToday()} />
    </DashboardLayout>
  );
}
