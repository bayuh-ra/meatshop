import { requireCustomer } from '../../../../lib/auth/session';
import { withApi } from '../../../../lib/http';
import { customerAddressSchema } from '../../../../schema/customer-address';
import { createAddress, listAddresses } from '../../../../services/addresses';

// The logged-in customer's saved addresses, default first.
export const GET = withApi(async () => {
  const actor = await requireCustomer();
  return Response.json({ addresses: await listAddresses(actor) });
});

export const POST = withApi(async (req) => {
  const actor = await requireCustomer();
  const input = customerAddressSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await createAddress(actor, input), { status: 201 });
});
