import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../lib/http';

const requireCustomer = vi.fn();
const cancelOwnOrder = vi.fn();
vi.mock('../../lib/auth/session', () => ({ requireCustomer: () => requireCustomer() }));
vi.mock('../../lib/db', () => ({ prisma: {} }));
vi.mock('../../services/orders', () => ({ cancelOwnOrder: (...args: unknown[]) => cancelOwnOrder(...args) }));

import { POST } from '../../app/api/orders/[id]/cancel/route';

const ACTOR = { id: 'user-1', userType: 'customer' };
const post = (body?: unknown) =>
  POST(new Request('http://localhost/api/orders/o1/cancel', { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) }), { params: Promise.resolve({ id: 'o1' }) });

describe('/api/orders/[id]/cancel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireCustomer.mockResolvedValue(ACTOR);
    cancelOwnOrder.mockResolvedValue({ id: 'o1', status: 'cancelled' });
  });

  it('cancels as the logged-in customer, with or without a reason', async () => {
    const res = await post({ reason: 'Changed my mind' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ order: { id: 'o1', status: 'cancelled' } });
    expect(cancelOwnOrder).toHaveBeenLastCalledWith(ACTOR, 'o1', 'Changed my mind');
    await post();
    expect(cancelOwnOrder).toHaveBeenLastCalledWith(ACTOR, 'o1', undefined);
  });

  it.each([[{ reason: 'anything I like' }], [{ status: 'delivered' }]])('refuses %j', async (body) => {
    expect((await post(body)).status).toBe(400);
    expect(cancelOwnOrder).not.toHaveBeenCalled();
  });

  it('refuses when the login check fails', async () => {
    requireCustomer.mockRejectedValue(new HttpError(401, 'UNAUTHENTICATED'));
    expect((await post({})).status).toBe(401);
    expect(cancelOwnOrder).not.toHaveBeenCalled();
  });
});
