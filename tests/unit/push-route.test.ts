import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../lib/http';

const requireCustomer = vi.fn();
const upsertSubscription = vi.fn();
const deleteSubscription = vi.fn();
vi.mock('../../lib/auth/session', () => ({ requireCustomer: () => requireCustomer() }));
vi.mock('../../lib/db', () => ({ prisma: {} }));
vi.mock('../../prisma/helper/push', () => ({
  upsertSubscription: (a: unknown, b: unknown) => upsertSubscription(a, b),
  deleteSubscription: (a: unknown) => deleteSubscription(a),
  listSubscriptions: vi.fn(),
}));

import { DELETE, POST } from '../../app/api/push/subscribe/route';

const ACTOR = { id: 'user-1', userType: 'customer' };
const sub = { endpoint: 'https://push.example/abc', keys: { p256dh: 'kkk', auth: 'aaa' } };
const post = (b: unknown) =>
  POST(new Request('http://localhost/api/push/subscribe', { method: 'POST', body: JSON.stringify(b), headers: { 'content-type': 'application/json' } }), {});

describe('/api/push/subscribe', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireCustomer.mockResolvedValue(ACTOR);
    upsertSubscription.mockResolvedValue(undefined);
    deleteSubscription.mockResolvedValue(undefined);
  });

  it('stores a subscription for the logged-in customer', async () => {
    const res = await post(sub);
    expect(res.status).toBe(200);
    expect(upsertSubscription).toHaveBeenCalledWith('user-1', { endpoint: sub.endpoint, p256dh: 'kkk', auth: 'aaa' });
  });

  it('rejects a malformed body (400)', async () => {
    const res = await post({ endpoint: 'not-a-url' });
    expect(res.status).toBe(400);
    expect(upsertSubscription).not.toHaveBeenCalled();
  });

  it('removes a subscription by endpoint', async () => {
    const res = await DELETE(new Request(`http://localhost/api/push/subscribe?endpoint=${encodeURIComponent(sub.endpoint)}`, { method: 'DELETE' }), {});
    expect(res.status).toBe(200);
    expect(deleteSubscription).toHaveBeenCalledWith(sub.endpoint);
  });

  it.each([
    [401, 'UNAUTHENTICATED'],
    [403, 'FORBIDDEN'],
  ])('refuses when the login check fails (%i)', async (status, code) => {
    requireCustomer.mockRejectedValue(new HttpError(status, code));
    expect((await post(sub)).status).toBe(status);
  });
});
