import { redirect } from 'next/navigation';
import { DashboardLayout } from '@/app/internal/_components/dashboard-layout';
import { getTransfer } from '@/services/inventory/transfers';
import { can } from '@/lib/rbac/can';
import { requireInternal } from '@/lib/auth/session';
import { PaperForm } from './_components/paper-form';

// The paper that goes to a location (nobody there uses the app): a request, or a delivery note. Needs inventory read.
export default async function PrintTransferPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireInternal();
  if (!(await can(actor, 'inventory', 'read'))) redirect('/unauthorized');
  const transfer = await getTransfer(actor, (await params).id).catch(() => null);
  if (!transfer) redirect('/internal/inventory?tab=transfers');
  const isDelivery = transfer.toBranch.type === 'storage';
  // Back to the branch's side, never the location's.
  const back = `/internal/inventory?tab=transfers&branch=${isDelivery ? transfer.fromBranch.id : transfer.toBranch.id}`;

  return (
    <DashboardLayout
      title={isDelivery ? 'Stock delivery form' : 'Stock request form'}
      crumbs={[{ label: 'Inventory', href: back }, { label: transfer.number }]}
      hideBranch
    >
      <PaperForm transfer={transfer} backHref={back} />
    </DashboardLayout>
  );
}
