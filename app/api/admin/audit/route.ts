import { listAuditLogs } from '../../../../services/audit';
import { requirePermission } from '../../../../lib/rbac/can';
import { withApi } from '../../../../lib/http';

export const GET = withApi(async (req) => {
  const actor = await requirePermission('audit_logs', 'read');
  const raw = Number(new URL(req.url).searchParams.get('limit'));
  const limit = Number.isFinite(raw) && raw > 0 ? raw : undefined;
  return Response.json(await listAuditLogs(actor, { limit }));
});
