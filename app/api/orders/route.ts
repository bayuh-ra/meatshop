import { requireCustomer } from '../../../lib/auth/session';
import { withApi } from '../../../lib/http';
import { getMyOrder, listMyOrders, placeOrder } from '../../../services/orders';

// A customer places their own order. Totals are recomputed server-side; the body never carries prices.
export const POST = withApi(async (req) => {
  const actor = await requireCustomer();
  const body = await req.json().catch(() => ({}));
  const { id } = await placeOrder(actor, body);
  // Answer with what a customer may see, not the stored row.
  return Response.json({ order: await getMyOrder(actor, id) }, { status: 201 });
});

// The logged-in customer's own orders, newest first.
export const GET = withApi(async () => {
  const actor = await requireCustomer();
  return Response.json({ orders: await listMyOrders(actor) });
});
