import { getApprovalLimitCents, saveApprovalLimit } from '../../../../../services/inventory/approval-limit';
import { requirePermission } from '../../../../../lib/rbac/can';
import { withApi } from '../../../../../lib/http';

// The amount over which a delivery waits for approval, in cents.
export const GET = withApi(async () => {
  await requirePermission('inventory', 'read');
  return Response.json({ limitCents: await getApprovalLimitCents() });
});

// Change it: Inventory → Update and an all-branches admin (checked in the service).
export const PUT = withApi(async (req) => {
  const actor = await requirePermission('inventory', 'update');
  return Response.json(await saveApprovalLimit(actor, await req.json().catch(() => ({}))));
});
