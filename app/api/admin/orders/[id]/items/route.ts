import { requirePermission } from '../../../../../../lib/rbac/can';
import { withApi } from '../../../../../../lib/http';
import { idSchema } from '../../../../../../schema/access';
import { pickOrderSchema } from '../../../../../../schema/order-picking';
import { pickOrderItems } from '../../../../../../services/order-picking';

type Ctx = { params: Promise<{ id: string }> };

// Staff save what they picked. The service recomputes the order's money.
export const PATCH = withApi(async (req, { params }: Ctx) => {
  const actor = await requirePermission('orders', 'update');
  const id = idSchema.parse((await params).id);
  const input = pickOrderSchema.parse(await req.json().catch(() => ({})));
  return Response.json({ order: await pickOrderItems(actor, id, input) });
});
