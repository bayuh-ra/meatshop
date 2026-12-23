import { requireCustomer } from '../../../../lib/auth/session';
import { withApi } from '../../../../lib/http';
import { getMyOrder } from '../../../../services/orders';

type Ctx = { params: Promise<{ id: string }> };

// One of the logged-in customer's own orders. Another customer's order answers 404.
export const GET = withApi(async (_req, { params }: Ctx) => {
  const actor = await requireCustomer();
  const { id } = await params;
  return Response.json({ order: await getMyOrder(actor, id) });
});
