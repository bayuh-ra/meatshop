import { redirect } from 'next/navigation';
import { DashboardLayout } from '@/app/internal/_components/dashboard-layout';
import { CustomersManager } from '@/app/internal/customers/_components/customers-manager';
import { listCustomers } from '@/services/customers';
import { can } from '@/lib/rbac/can';
import { isAllBranches } from '@/lib/rbac/branch';
import { requireInternal } from '@/lib/auth/session';

export default async function CustomersPage() {
  const actor = await requireInternal();

  // Customers are shared by every branch, so only all-branch users (Admin, Super Admin) may open this.
  if (!isAllBranches(actor) || !(await can(actor, 'users', 'read'))) redirect('/unauthorized');

  const [customers, canUpdate] = await Promise.all([listCustomers(), can(actor, 'users', 'update')]);

  return (
    <DashboardLayout title="Customers" eyebrow="Customers" hideBranch>
      <CustomersManager customers={customers} perms={{ update: canUpdate }} />
    </DashboardLayout>
  );
}
