import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../lib/http';

const requirePermission = vi.fn();
const svc = { listReceivings: vi.fn(), receiveStock: vi.fn() };
vi.mock('../../lib/rbac/can', () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a) }));
vi.mock('../../services/inventory/receiving', () => ({
  listReceivings: (...a: unknown[]) => svc.listReceivings(...a),
  receiveStock: (...a: unknown[]) => svc.receiveStock(...a),
}));

import { GET, POST } from '../../app/api/admin/inventory/receivings/route';

const ID = '11111111-1111-4111-8111-111111111111';
const ACTOR = { id: 'actor', userType: 'admin', status: 'active', branchId: null };
const BODY = {
  branchId: ID,
  supplierId: ID,
  receiptNo: 'DR-1',
  receivedAt: '2026-12-15T02:30:00.000Z',
  lines: [{ branchProductId: ID, quantity: '2', unitCost: '10', expiryDate: '2027-01-01' }],
};
const req = (method: string, body?: unknown, url = 'http://localhost/x') =>
  new Request(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
const ctx = {} as never;

describe('/api/admin/inventory/receivings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requirePermission.mockResolvedValue(ACTOR);
    svc.listReceivings.mockResolvedValue({ receivings: [], suppliers: [] });
    svc.receiveStock.mockResolvedValue({ id: ID, number: 'RCV-X-20261215-0001' });
  });

  it('GET needs inventory:read and a branch id', async () => {
    const res = await GET(req('GET', undefined, `http://localhost/x?branchId=${ID}`), ctx);
    expect(requirePermission).toHaveBeenCalledWith('inventory', 'read');
    expect(res.status).toBe(200);
    expect(svc.listReceivings).toHaveBeenCalledWith(ACTOR, ID);
    expect((await GET(req('GET'), ctx)).status).toBe(400);
  });

  it('POST needs inventory:create and answers 201', async () => {
    const res = await POST(req('POST', BODY), ctx);
    expect(requirePermission).toHaveBeenCalledWith('inventory', 'create');
    expect(res.status).toBe(201);
    expect(svc.receiveStock).toHaveBeenCalledWith(ACTOR, expect.objectContaining({ receiptNo: 'DR-1' }));
  });

  it('POST without a receipt number or lines answers 400', async () => {
    expect((await POST(req('POST', { ...BODY, receiptNo: '' }), ctx)).status).toBe(400);
    expect((await POST(req('POST', { ...BODY, lines: [] }), ctx)).status).toBe(400);
    expect((await POST(req('POST', { ...BODY, supplierId: '' }), ctx)).status).toBe(400);
    expect(svc.receiveStock).not.toHaveBeenCalled();
  });

  it('POST with a unit cost of 2000000 answers 400, not 500', async () => {
    const res = await POST(req('POST', { ...BODY, lines: [{ ...BODY.lines[0], unitCost: '2000000' }] }), ctx);
    expect(res.status).toBe(400);
    expect(svc.receiveStock).not.toHaveBeenCalled();
  });

  it('POST without permission answers 403', async () => {
    requirePermission.mockRejectedValue(new HttpError(403, 'FORBIDDEN', 'Not allowed'));
    expect((await POST(req('POST', BODY), ctx)).status).toBe(403);
    expect(svc.receiveStock).not.toHaveBeenCalled();
  });
});
