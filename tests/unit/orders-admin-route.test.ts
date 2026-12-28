import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../lib/http';

const requirePermission = vi.fn();
const listOrders = vi.fn();
const confirmOrder = vi.fn();
const markOutForDelivery = vi.fn();
const markDelivered = vi.fn();
const cancelOrder = vi.fn();
const markReady = vi.fn();
const markFailedDelivery = vi.fn();
const markCollected = vi.fn();
vi.mock('../../lib/rbac/can', () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a) }));
vi.mock('../../services/orders', () => ({
  listOrders: (...a: unknown[]) => listOrders(...a),
  getOrder: vi.fn(),
  confirmOrder: (...a: unknown[]) => confirmOrder(...a),
  markOutForDelivery: (...a: unknown[]) => markOutForDelivery(...a),
  markDelivered: (...a: unknown[]) => markDelivered(...a),
  cancelOrder: (...a: unknown[]) => cancelOrder(...a),
  markReady: (...a: unknown[]) => markReady(...a),
  markFailedDelivery: (...a: unknown[]) => markFailedDelivery(...a),
  markCollected: (...a: unknown[]) => markCollected(...a),
}));

import { GET } from '../../app/api/admin/orders/route';
import { GET as getOne } from '../../app/api/admin/orders/[id]/route';
import { POST } from '../../app/api/admin/orders/[id]/transition/route';

const ADMIN = { id: 'actor', userType: 'admin', status: 'active', branchId: null };
const ID = '0192f0a0-0000-7000-8000-000000000009';
const transition = (id: string, body: unknown) =>
  POST(new Request('http://localhost/x', { method: 'POST', body: JSON.stringify(body) }), { params: Promise.resolve({ id }) });

describe('/api/admin/orders', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requirePermission.mockResolvedValue(ADMIN);
    listOrders.mockResolvedValue([]);
    confirmOrder.mockResolvedValue({ id: ID, status: 'confirmed' });
  });

  it('GET checks orders:read and lists', async () => {
    const res = await GET(new Request('http://localhost/api/admin/orders'), {});
    expect(res.status).toBe(200);
    expect(requirePermission).toHaveBeenCalledWith('orders', 'read');
    expect(listOrders).toHaveBeenCalled();
  });

  it('GET keeps branch staff to their own branch whatever they ask for', async () => {
    requirePermission.mockResolvedValue({ id: 'actor', userType: 'branch_staff', status: 'active', branchId: 'mine' });
    await GET(new Request('http://localhost/api/admin/orders?branchId=theirs'), {});
    expect(listOrders).toHaveBeenCalledWith(expect.anything(), { status: undefined, branchId: 'mine' });
  });

  it('GET one rejects a malformed order id (400)', async () => {
    const res = await getOne(new Request('http://localhost/x'), { params: Promise.resolve({ id: 'nope' }) });
    expect(res.status).toBe(400);
  });

  it('POST transition checks orders:update and confirms', async () => {
    const res = await transition(ID, { to: 'confirm' });
    expect(res.status).toBe(200);
    expect(requirePermission).toHaveBeenCalledWith('orders', 'update');
    expect(confirmOrder).toHaveBeenCalledWith(ADMIN, ID);
  });

  it('POST transition rejects a malformed order id (400) and calls no service', async () => {
    const res = await transition('nope', { to: 'confirm' });
    expect(res.status).toBe(400);
    expect(confirmOrder).not.toHaveBeenCalled();
  });

  it('POST transition maps ready and failed (with reason)', async () => {
    expect((await transition(ID, { to: 'ready' })).status).toBe(200);
    expect(markReady).toHaveBeenCalledWith(ADMIN, ID);
    expect((await transition(ID, { to: 'failed', reason: 'No one home' })).status).toBe(200);
    expect(markFailedDelivery).toHaveBeenCalledWith(ADMIN, ID, 'No one home');
  });

  it('POST transition cannot collect a pickup order: that needs the PIN route', async () => {
    expect((await transition(ID, { to: 'collected' })).status).toBe(400);
    expect(markCollected).not.toHaveBeenCalled();
  });

  it('POST transition rejects an unknown action (400) and calls no service', async () => {
    const res = await transition(ID, { to: 'ship' });
    expect(res.status).toBe(400);
    expect(confirmOrder).not.toHaveBeenCalled();
  });

  it('POST transition refuses a non-orders actor (403)', async () => {
    requirePermission.mockRejectedValue(new HttpError(403, 'FORBIDDEN'));
    const res = await transition(ID, { to: 'confirm' });
    expect(res.status).toBe(403);
    expect(confirmOrder).not.toHaveBeenCalled();
  });
});
