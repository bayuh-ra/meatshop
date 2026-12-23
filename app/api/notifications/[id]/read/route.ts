import { requireCustomer } from '../../../../../lib/auth/session';
import { withApi } from '../../../../../lib/http';
import { markMyNotificationRead } from '../../../../../services/notifications';

type Ctx = { params: Promise<{ id: string }> };

// Mark one of the logged-in customer's own notifications read. A row that isn't theirs is a no-op.
export const POST = withApi(async (_req, { params }: Ctx) => {
  const actor = await requireCustomer();
  const { id } = await params;
  await markMyNotificationRead(actor, id);
  return Response.json({ ok: true });
});
