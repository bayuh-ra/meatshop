import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../lib/http';

const requirePermission = vi.fn();
const svc = { listTransfers: vi.fn(), createTransfer: vi.fn(), actOnTransfer: vi.fn() };
vi.mock('../../lib/rbac/can', () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a) }));
vi.mock('../../services/inventory/transfers', () => ({
  listTransfers: (...a: unknown[]) => svc.listTransfers(...a),
  createTransfer: (...a: unknown[]) => svc.createTransfer(...a),
  actOnTransfer: (...a: unknown[]) => svc.actOnTransfer(...a),
}));

import { GET, POST } from '../../app/api/admin/inventory/transfers/route';
import { POST as ACT } from '../../app/api/admin/inventory/transfers/[id]/route';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const ACTOR = { id: 'actor', userType: 'admin', status: 'active', branchId: null };
const BODY = { mode: 'send', fromBranchId: A, toBranchId: B, lines: [{ productId: A, quantity: '1' }] };
const req = (method: string, body?: unknown, url = 'http://localhost/x') => new Request(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
const ctx = {} as never;
const idCtx = (id: string) => ({ params: Promise.resolve({ id }) }) as never;

describe('/api/admin/inventory/transfers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requirePermission.mockResolvedValue(ACTOR);
    svc.listTransfers.mockResolvedValue({ transfers: [], branches: [] });
    svc.createTransfer.mockResolvedValue({ id: A, number: 'TRF-X-20261215-0001', status: 'dispatched' });
    svc.actOnTransfer.mockResolvedValue({ id: A, status: 'received' });
  });

  it('GET needs inventory:read and a branch id', async () => {
    const res = await GET(req('GET', undefined, `http://localhost/x?branchId=${A}`), ctx);
    expect(requirePermission).toHaveBeenCalledWith('inventory', 'read');
    expect(res.status).toBe(200);
    expect(svc.listTransfers).toHaveBeenCalledWith(ACTOR, A);
    expect((await GET(req('GET'), ctx)).status).toBe(400);
  });

  it('POST (send / request) needs inventory:create and answers 201', async () => {
    const res = await POST(req('POST', BODY), ctx);
    expect(requirePermission).toHaveBeenCalledWith('inventory', 'create');
    expect(res.status).toBe(201);
    expect(svc.createTransfer).toHaveBeenCalledWith(ACTOR, expect.objectContaining({ mode: 'send', fromBranchId: A, toBranchId: B }));
  });

  it('POST with the same branch on both sides answers 400 and calls nothing', async () => {
    expect((await POST(req('POST', { ...BODY, toBranchId: A }), ctx)).status).toBe(400);
    expect(svc.createTransfer).not.toHaveBeenCalled();
  });

  it('POST without permission answers 403', async () => {
    requirePermission.mockRejectedValue(new HttpError(403, 'FORBIDDEN', 'Not allowed'));
    expect((await POST(req('POST', BODY), ctx)).status).toBe(403);
    expect(svc.createTransfer).not.toHaveBeenCalled();
  });

  it('POST [id] {action} needs inventory:update and passes the action on', async () => {
    const res = await ACT(req('POST', { action: 'receive' }), idCtx(A));
    expect(requirePermission).toHaveBeenCalledWith('inventory', 'update');
    expect(res.status).toBe(200);
    expect(svc.actOnTransfer).toHaveBeenCalledWith(ACTOR, A, 'receive');
  });

  it('POST [id] with an unknown action or a bad id answers 400', async () => {
    expect((await ACT(req('POST', { action: 'approve' }), idCtx(A))).status).toBe(400);
    expect((await ACT(req('POST', { action: 'receive' }), idCtx('x'))).status).toBe(400);
    expect(svc.actOnTransfer).not.toHaveBeenCalled();
  });
});
