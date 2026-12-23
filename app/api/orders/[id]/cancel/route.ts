import { requireCustomer } from '../../../../../lib/auth/session';
import { withApi } from '../../../../../lib/http';
import { cancelOwnOrderSchema } from '../../../../../schema/orders';
import { cancelOwnOrder } from '../../../../../services/orders';

type Ctx = { params: Promise<{ id: string }> };

// A customer cancels one of their own orders, while the shop's cancel window allows it.
export const POST = withApi(async (req, { params }: Ctx) => {
  const actor = await requireCustomer();
  const { id } = await params;
  const { reason } = cancelOwnOrderSchema.parse(await req.json().catch(() => ({})));
  return Response.json({ order: await cancelOwnOrder(actor, id, reason) });
});
