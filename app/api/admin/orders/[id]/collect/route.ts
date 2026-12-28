import { requirePermission } from '../../../../../../lib/rbac/can';
import { withApi } from '../../../../../../lib/http';
import { idSchema } from '../../../../../../schema/access';
import { collectSchema } from '../../../../../../schema/collect';
import { collectAtCounter } from '../../../../../../services/orders';

type Ctx = { params: Promise<{ id: string }> };

// Pickup hand-over at the counter. The service checks the PIN and takes the payment under the order's lock.
export const POST = withApi(async (req, { params }: Ctx) => {
  const actor = await requirePermission('orders', 'update');
  const id = idSchema.parse((await params).id);
  const input = collectSchema.parse(await req.json().catch(() => ({})));
  return Response.json({ order: await collectAtCounter(actor, id, input) });
});
