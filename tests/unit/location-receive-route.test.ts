import { beforeEach, describe, expect, it, vi } from 'vitest';

const requirePermission = vi.fn();
const receiveFromLocation = vi.fn();
vi.mock('../../lib/rbac/can', () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a) }));
vi.mock('../../services/inventory/location-requests', () => ({ receiveFromLocation: (...a: unknown[]) => receiveFromLocation(...a) }));

import { POST } from '../../app/api/admin/inventory/transfers/[id]/receive/route';

const ID = '11111111-1111-4111-8111-111111111111';
const ACTOR = { id: 'actor', userType: 'admin', status: 'active', branchId: null };
const BODY = { lines: [{ lineId: ID, quantity: '1.8', expiryDate: '2027-01-05', batchCode: 'A1' }] };
const req = (body: unknown) => new Request('http://localhost/x', { method: 'POST', body: JSON.stringify(body) });
const idCtx = (id: string) => ({ params: Promise.resolve({ id }) }) as never;

describe('POST /api/admin/inventory/transfers/[id]/receive (from a location)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requirePermission.mockResolvedValue(ACTOR);
    receiveFromLocation.mockResolvedValue({ id: ID, status: 'received' });
  });

  it('needs inventory:update and passes what arrived to the service', async () => {
    const res = await POST(req(BODY), idCtx(ID));
    expect(requirePermission).toHaveBeenCalledWith('inventory', 'update');
    expect([res.status, await res.json()]).toEqual([200, { id: ID, status: 'received' }]);
    expect(receiveFromLocation).toHaveBeenCalledWith(ACTOR, ID, BODY);
  });

  it('a bad id or body answers 400 without calling the service', async () => {
    expect((await POST(req(BODY), idCtx('nope'))).status).toBe(400);
    expect((await POST(req({ lines: [{ lineId: 'x', quantity: '1' }] }), idCtx(ID))).status).toBe(400);
    expect(receiveFromLocation).not.toHaveBeenCalled();
  });
});
