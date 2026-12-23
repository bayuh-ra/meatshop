import { withApi } from '../../../../lib/http';
import { listSlots } from '../../../../lib/orders/slots';
import { placeOrderSchema } from '../../../../schema/orders';

const querySchema = placeOrderSchema.pick({ branchId: true, fulfillment: true });

// Public: a shopper sees the free times before logging in.
export const GET = withApi(async (req) => {
  const { branchId, fulfillment } = querySchema.parse(Object.fromEntries(new URL(req.url).searchParams));
  return Response.json({ slots: await listSlots(branchId, fulfillment, new Date()) });
});
