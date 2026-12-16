import { requireCustomer } from '../../../../lib/auth/session';
import { withApi } from '../../../../lib/http';
import { getMyAccount } from '../../../../services/customers';

// The logged-in customer's own details.
export const GET = withApi(async () => {
  const actor = await requireCustomer();
  return Response.json({ account: await getMyAccount(actor) });
});
