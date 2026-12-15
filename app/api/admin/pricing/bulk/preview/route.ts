import { bulkInputSchema } from '../../../../../../schema/pricing';
import { bulkPreview } from '../../../../../../services/pricing';
import { requirePermission } from '../../../../../../lib/rbac/can';
import { withApi } from '../../../../../../lib/http';

// What a bulk change would do. Changes nothing; part of the change flow, so it needs update.
export const POST = withApi(async (req) => {
  const actor = await requirePermission('branch_products', 'update');
  const input = bulkInputSchema.parse(await req.json().catch(() => ({})));
  return Response.json({ lines: await bulkPreview(actor, input) });
});
