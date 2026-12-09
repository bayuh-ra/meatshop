import { redirect } from 'next/navigation';
import { DashboardLayout } from '@/app/internal/_components/dashboard-layout';
import { SuppliersManager } from '@/app/internal/suppliers/_components/suppliers-manager';
import { listSuppliers } from '@/services/suppliers';
import { can } from '@/lib/rbac/can';
import { requireInternal } from '@/lib/auth/session';

export default async function SuppliersPage() {
  const actor = await requireInternal();

  if (!(await can(actor, 'suppliers', 'read'))) redirect('/unauthorized');

  const [suppliers, canCreate, canUpdate] = await Promise.all([
    listSuppliers(),
    can(actor, 'suppliers', 'create'),
    can(actor, 'suppliers', 'update'),
  ]);

  return (
    <DashboardLayout title="Suppliers" eyebrow="Catalog & Stock" hideBranch>
      <SuppliersManager suppliers={suppliers} perms={{ create: canCreate, update: canUpdate }} />
    </DashboardLayout>
  );
}
