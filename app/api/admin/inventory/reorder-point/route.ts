import { reorderPointSchema } from '../../../../../schema/inventory';
import { setReorderPoint } from '../../../../../services/inventory/levels';
import { requirePermission } from '../../../../../lib/rbac/can';
import { withApi } from '../../../../../lib/http';

// Sets one branch product's reorder point, typed in the product's unit.
export const PATCH = withApi(async (req) => {
  const actor = await requirePermission('inventory', 'update');
  const input = reorderPointSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await setReorderPoint(actor, input));
});
