import { requirePermission } from '../../../../../../lib/rbac/can';
import { withApi } from '../../../../../../lib/http';
import { orderTransitionSchema } from '../../../../../../schema/orders';
import { cancelOrder, confirmOrder, markDelivered, markOutForDelivery } from '../../../../../../services/orders';

type Ctx = { params: Promise<{ id: string }> };

// Staff moves an order along the lifecycle. The service validates the transition.
export const POST = withApi(async (req, { params }: Ctx) => {
  const actor = await requirePermission('orders', 'update');
  const { id } = await params;
  const { to, reason } = orderTransitionSchema.parse(await req.json().catch(() => ({})));
  switch (to) {
    case 'confirm':
      return Response.json({ order: await confirmOrder(actor, id) });
    case 'out_for_delivery':
      return Response.json({ order: await markOutForDelivery(actor, id) });
    case 'delivered':
      return Response.json({ order: await markDelivered(actor, id) });
    case 'cancel':
      return Response.json({ order: await cancelOrder(actor, id, reason) });
  }
});
