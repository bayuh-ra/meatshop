import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../lib/http';

const requireCustomer = vi.fn();
const placeOrder = vi.fn();
const listMyOrders = vi.fn();
const getMyOrder = vi.fn();
vi.mock('../../lib/auth/session', () => ({ requireCustomer: () => requireCustomer() }));
vi.mock('../../lib/db', () => ({ prisma: {} }));
vi.mock('../../services/orders', () => ({
  placeOrder: (a: unknown, b: unknown) => placeOrder(a, b),
  listMyOrders: (a: unknown) => listMyOrders(a),
  getMyOrder: (a: unknown, b: unknown) => getMyOrder(a, b),
}));

import { GET, POST } from '../../app/api/orders/route';

const ACTOR = { id: 'user-1', userType: 'customer' };
const body = {
  idempotencyKey: '0192f0a0-0000-7000-8000-000000000001',
  branchId: '0192f0a0-0000-7000-8000-000000000002',
  fulfillment: 'pickup',
  paymentMethod: 'pay_at_pickup',
  slot: 'Today 2:00-3:00 PM',
  lines: [{ productId: '0192f0a0-0000-7000-8000-000000000003', qty: 1 }],
};
const post = (b: unknown) =>
  POST(new Request('http://localhost/api/orders', { method: 'POST', body: JSON.stringify(b), headers: { 'content-type': 'application/json' } }), {});
const get = () => GET(new Request('http://localhost/api/orders'), {});

describe('/api/orders', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireCustomer.mockResolvedValue(ACTOR);
    placeOrder.mockResolvedValue({ id: 'o1', status: 'placed' });
    listMyOrders.mockResolvedValue([]);
    getMyOrder.mockResolvedValue({ id: 'o1', number: 'ORD-1' });
  });

  it('places an order for the logged-in customer', async () => {
    const res = await post(body);
    expect(res.status).toBe(201);
    expect(placeOrder).toHaveBeenCalledWith(ACTOR, body);
    // The stored row is not sent back: the customer view of it is.
    expect(getMyOrder).toHaveBeenCalledWith(ACTOR, 'o1');
    expect(await res.json()).toEqual({ order: { id: 'o1', number: 'ORD-1' } });
  });

  it.each([
    [401, 'UNAUTHENTICATED'],
    [403, 'FORBIDDEN'],
  ])('refuses when the login check fails (%i)', async (status, code) => {
    requireCustomer.mockRejectedValue(new HttpError(status, code));
    expect((await post(body)).status).toBe(status);
    expect(placeOrder).not.toHaveBeenCalled();
  });

  it("lists the customer's own orders", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(listMyOrders).toHaveBeenCalledWith(ACTOR);
  });
});
