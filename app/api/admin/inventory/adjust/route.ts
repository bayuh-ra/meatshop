import { adjustSchema } from '../../../../../schema/inventory';
import { adjustStock } from '../../../../../services/inventory/levels';
import { requirePermission } from '../../../../../lib/rbac/can';
import { withApi } from '../../../../../lib/http';

// Add stock (new batch, needs an expiry date) or remove it earliest-expiry first. 409 when there is not enough.
export const POST = withApi(async (req) => {
  const actor = await requirePermission('inventory', 'update');
  const input = adjustSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await adjustStock(actor, input));
});
