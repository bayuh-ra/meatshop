import { requireCustomer } from '../../../../lib/auth/session';
import { withApi } from '../../../../lib/http';
import { markAllMyRead } from '../../../../services/notifications';

// Mark all of the logged-in customer's notifications read.
export const POST = withApi(async () => {
  const actor = await requireCustomer();
  await markAllMyRead(actor);
  return Response.json({ ok: true });
});
