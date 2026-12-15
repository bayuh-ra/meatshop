import { bulkApplySchema } from '../../../../../schema/pricing';
import { bulkApply } from '../../../../../services/pricing';
import { requirePermission } from '../../../../../lib/rbac/can';
import { withApi } from '../../../../../lib/http';

// Saves the previewed bulk change: all lines or none (409 if any price changed since the preview).
export const POST = withApi(async (req) => {
  const actor = await requirePermission('branch_products', 'update');
  const input = bulkApplySchema.parse(await req.json().catch(() => ({})));
  return Response.json(await bulkApply(actor, input));
});
