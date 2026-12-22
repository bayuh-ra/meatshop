import { requireCustomer } from '../../../../lib/auth/session';
import { HttpError, withApi } from '../../../../lib/http';
import { pushSubscriptionSchema } from '../../../../schema/push';
import { deleteSubscription, upsertSubscription } from '../../../../prisma/helper/push';

// Store (or refresh) the logged-in customer's browser push subscription.
export const POST = withApi(async (req) => {
  const actor = await requireCustomer();
  const body = await req.json().catch(() => ({}));
  const parsed = pushSubscriptionSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, 'INVALID', parsed.error.issues[0]?.message ?? 'Invalid subscription');
  const { endpoint, keys } = parsed.data;
  await upsertSubscription(actor.id, { endpoint, p256dh: keys.p256dh, auth: keys.auth });
  return Response.json({ ok: true });
});

// Remove a subscription by endpoint (on unsubscribe / permission revoke).
export const DELETE = withApi(async (req) => {
  const actor = await requireCustomer();
  const fromQuery = new URL(req.url).searchParams.get('endpoint');
  const endpoint = fromQuery ?? (await req.json().catch(() => ({}))).endpoint;
  if (!endpoint || typeof endpoint !== 'string') throw new HttpError(400, 'INVALID', 'Missing endpoint');
  await deleteSubscription(endpoint, actor.id);
  return Response.json({ ok: true });
});
