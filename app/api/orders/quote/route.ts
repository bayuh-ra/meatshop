import { withApi } from '../../../../lib/http';
import { quoteSchema } from '../../../../schema/quote';
import { quoteOrder } from '../../../../services/quote';

// Public: a shopper sees the price of a cart before logging in. Nothing is written.
export const POST = withApi(async (req) => {
  const input = quoteSchema.parse(await req.json().catch(() => ({})));
  return Response.json({ quote: await quoteOrder(null, input) });
});
