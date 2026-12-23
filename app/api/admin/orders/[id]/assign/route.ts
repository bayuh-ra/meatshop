import { requirePermission } from '../../../../../../lib/rbac/can';
import { withApi } from '../../../../../../lib/http';
import { idSchema } from '../../../../../../schema/access';
import { assignRiderSchema } from '../../../../../../schema/orders';
import { assignRider } from '../../../../../../services/orders';

type Ctx = { params: Promise<{ id: string }> };

// Staff puts a rider on a ready order, or replaces one after a failed delivery.
export const POST = withApi(async (req, { params }: Ctx) => {
  const actor = await requirePermission('orders', 'update');
  const id = idSchema.parse((await params).id);
  const { riderId } = assignRiderSchema.parse(await req.json().catch(() => ({})));
  return Response.json({ order: await assignRider(actor, id, riderId) });
});
