import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../lib/http';

const requirePermission = vi.fn();
const assignRider = vi.fn();
vi.mock('../../lib/rbac/can', () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a) }));
vi.mock('../../services/orders', () => ({ assignRider: (...a: unknown[]) => assignRider(...a) }));

import { POST } from '../../app/api/admin/orders/[id]/assign/route';

const ADMIN = { id: 'actor', userType: 'admin', status: 'active', branchId: null };
const ID = '0192f0a0-0000-7000-8000-000000000009';
const RIDER = '0192f0a0-0000-7000-8000-000000000011';
const assign = (id: string, body: unknown) =>
  POST(new Request('http://localhost/x', { method: 'POST', body: JSON.stringify(body) }), { params: Promise.resolve({ id }) });

describe('/api/admin/orders/[id]/assign', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requirePermission.mockResolvedValue(ADMIN);
    assignRider.mockResolvedValue({ id: ID, riderId: RIDER });
  });

  it('checks orders:update and assigns', async () => {
    const res = await assign(ID, { riderId: RIDER });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ order: { id: ID, riderId: RIDER } });
    expect(requirePermission).toHaveBeenCalledWith('orders', 'update');
    expect(assignRider).toHaveBeenCalledWith(ADMIN, ID, RIDER);
  });

  it('rejects a bad order id or rider id (400) and calls no service', async () => {
    expect((await assign('nope', { riderId: RIDER })).status).toBe(400);
    expect((await assign(ID, { riderId: 'nope' })).status).toBe(400);
    expect((await assign(ID, {})).status).toBe(400);
    expect(assignRider).not.toHaveBeenCalled();
  });

  it('passes on a conflict from the service (409)', async () => {
    assignRider.mockRejectedValue(new HttpError(409, 'CONFLICT', 'Another rider is already assigned to this order'));
    expect((await assign(ID, { riderId: RIDER })).status).toBe(409);
  });

  it('refuses a non-orders actor (403)', async () => {
    requirePermission.mockRejectedValue(new HttpError(403, 'FORBIDDEN'));
    expect((await assign(ID, { riderId: RIDER })).status).toBe(403);
    expect(assignRider).not.toHaveBeenCalled();
  });
});
