import { requireCustomer } from '../../../lib/auth/session';
import { withApi } from '../../../lib/http';
import { listMyNotifications, myUnreadCount } from '../../../services/notifications';

// The logged-in customer's own notifications, newest first, plus the unread count.
export const GET = withApi(async (req) => {
  const actor = await requireCustomer();
  const sp = new URL(req.url).searchParams;
  const input = {
    unreadOnly: sp.get('unreadOnly') === 'true' ? true : undefined,
    take: sp.get('take') ? Number(sp.get('take')) : undefined,
  };
  const [notifications, unreadCount] = await Promise.all([listMyNotifications(actor, input), myUnreadCount(actor)]);
  return Response.json({ notifications, unreadCount });
});
