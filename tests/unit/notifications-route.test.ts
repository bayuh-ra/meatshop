import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../lib/http';

const requireCustomer = vi.fn();
const listMyNotifications = vi.fn();
const myUnreadCount = vi.fn();
const markMyNotificationRead = vi.fn();
const markAllMyRead = vi.fn();
vi.mock('../../lib/auth/session', () => ({ requireCustomer: () => requireCustomer() }));
vi.mock('../../lib/db', () => ({ prisma: {} }));
vi.mock('../../services/notifications', () => ({
  listMyNotifications: (a: unknown, b: unknown) => listMyNotifications(a, b),
  myUnreadCount: (a: unknown) => myUnreadCount(a),
  markMyNotificationRead: (a: unknown, b: unknown) => markMyNotificationRead(a, b),
  markAllMyRead: (a: unknown) => markAllMyRead(a),
}));

import { GET } from '../../app/api/notifications/route';
import { POST as READ } from '../../app/api/notifications/[id]/read/route';

const ACTOR = { id: 'user-1', userType: 'customer' };
const get = (url = 'http://localhost/api/notifications') => GET(new Request(url), {});
const read = (id: string) => READ(new Request(`http://localhost/api/notifications/${id}/read`, { method: 'POST' }), { params: Promise.resolve({ id }) });

describe('/api/notifications', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireCustomer.mockResolvedValue(ACTOR);
    listMyNotifications.mockResolvedValue([{ id: 'n1' }]);
    myUnreadCount.mockResolvedValue(1);
    markMyNotificationRead.mockResolvedValue(undefined);
  });

  it('returns the customer notifications + unread count', async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(myUnreadCount).toHaveBeenCalledWith(ACTOR);
    expect(await res.json()).toEqual({ notifications: [{ id: 'n1' }], unreadCount: 1 });
  });

  it('passes unreadOnly through to the service', async () => {
    await get('http://localhost/api/notifications?unreadOnly=true');
    expect(listMyNotifications).toHaveBeenCalledWith(ACTOR, { unreadOnly: true, take: undefined });
  });

  it('marks one notification read for the logged-in customer', async () => {
    const res = await read('n1');
    expect(res.status).toBe(200);
    expect(markMyNotificationRead).toHaveBeenCalledWith(ACTOR, 'n1');
  });

  it.each([
    [401, 'UNAUTHENTICATED'],
    [403, 'FORBIDDEN'],
  ])('refuses when the login check fails (%i)', async (status, code) => {
    requireCustomer.mockRejectedValue(new HttpError(status, code));
    expect((await get()).status).toBe(status);
    expect(listMyNotifications).not.toHaveBeenCalled();
  });
});
