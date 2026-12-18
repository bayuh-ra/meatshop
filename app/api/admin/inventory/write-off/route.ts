import { writeOffSchema } from '../../../../../schema/inventory';
import { writeOffExpired } from '../../../../../services/inventory/levels';
import { requirePermission } from '../../../../../lib/rbac/can';
import { withApi } from '../../../../../lib/http';

// Writes off every expired batch of one branch product.
export const POST = withApi(async (req) => {
  const actor = await requirePermission('inventory', 'update');
  const input = writeOffSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await writeOffExpired(actor, input));
});
