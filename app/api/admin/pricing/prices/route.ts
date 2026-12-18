import { setPricesSchema } from '../../../../../schema/pricing';
import { setPrices } from '../../../../../services/pricing';
import { requirePermission } from '../../../../../lib/rbac/can';
import { withApi } from '../../../../../lib/http';

// One product's prices at one or more branches. Sends the old prices it showed; 409 if any changed since.
export const PATCH = withApi(async (req) => {
  const actor = await requirePermission('branch_products', 'update');
  const input = setPricesSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await setPrices(actor, input));
});
