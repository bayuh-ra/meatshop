import { redirect } from 'next/navigation';
import { DashboardLayout } from '@/app/internal/_components/dashboard-layout';
import { AuditManager } from '@/app/internal/admin/audit/_components/audit-manager';
import { listAuditLogs } from '@/services/audit';
import { can } from '@/lib/rbac/can';
import { requireInternal } from '@/lib/auth/session';

export const AUDIT_WINDOW = 1000;

export default async function AuditPage() {
  const actor = await requireInternal();

  if (!(await can(actor, 'audit_logs', 'read'))) redirect('/unauthorized');

  const initial = await listAuditLogs(actor, { limit: AUDIT_WINDOW });

  return (
    <DashboardLayout title="Audit Log" eyebrow="Administration" hideBranch>
      <AuditManager initial={initial} window={AUDIT_WINDOW} />
    </DashboardLayout>
  );
}
