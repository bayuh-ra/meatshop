import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../lib/http';

const requirePermission = vi.fn();
const svc = { approveReceiving: vi.fn(), rejectReceiving: vi.fn() };
vi.mock('../../lib/rbac/can', () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a) }));
vi.mock('../../services/inventory/receiving', () => ({
  approveReceiving: (...a: unknown[]) => svc.approveReceiving(...a),
  rejectReceiving: (...a: unknown[]) => svc.rejectReceiving(...a),
}));

import { POST as APPROVE } from '../../app/api/admin/inventory/receivings/[id]/approve/route';
import { POST as REJECT } from '../../app/api/admin/inventory/receivings/[id]/reject/route';

const ID = '11111111-1111-4111-8111-111111111111';
const ACTOR = { id: 'actor', userType: 'admin', status: 'active', branchId: null };
const req = (body?: unknown) => new Request('http://localhost/x', { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });
const ctx = (id = ID) => ({ params: Promise.resolve({ id }) }) as never;

describe('/api/admin/inventory/receivings/[id]/approve and /reject', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requirePermission.mockResolvedValue(ACTOR);
    svc.approveReceiving.mockResolvedValue({ id: ID, status: 'posted' });
    svc.rejectReceiving.mockResolvedValue({ id: ID, status: 'rejected' });
  });

  it('approve needs inventory:approve and calls the service', async () => {
    const res = await APPROVE(req(), ctx());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: ID, status: 'posted' });
    expect(requirePermission).toHaveBeenCalledWith('inventory', 'approve');
    expect(svc.approveReceiving).toHaveBeenCalledWith(ACTOR, ID);
  });

  it('reject needs inventory:approve and passes the trimmed reason', async () => {
    const res = await REJECT(req({ reason: '  4 kg short  ' }), ctx());
    expect(res.status).toBe(200);
    expect(requirePermission).toHaveBeenCalledWith('inventory', 'approve');
    expect(svc.rejectReceiving).toHaveBeenCalledWith(ACTOR, ID, { reason: '4 kg short' });
  });

  it('a bad id answers 400 on both', async () => {
    expect((await APPROVE(req(), ctx('nope'))).status).toBe(400);
    expect((await REJECT(req({ reason: 'Too warm' }), ctx('nope'))).status).toBe(400);
    expect(svc.approveReceiving).not.toHaveBeenCalled();
  });

  it('reject without a reason, or a reason under 3 characters, answers 400', async () => {
    expect((await REJECT(req(), ctx())).status).toBe(400);
    const short = await REJECT(req({ reason: ' ab ' }), ctx());
    expect(short.status).toBe(400);
    expect((await short.json()).fields.reason).toHaveLength(1);
    expect((await REJECT(req({ reason: 'x'.repeat(201) }), ctx())).status).toBe(400);
    expect(svc.rejectReceiving).not.toHaveBeenCalled();
  });

  it('without the permission nothing runs', async () => {
    requirePermission.mockRejectedValue(new HttpError(403, 'FORBIDDEN'));
    expect((await APPROVE(req(), ctx())).status).toBe(403);
    expect((await REJECT(req({ reason: 'Too warm' }), ctx())).status).toBe(403);
    expect(svc.approveReceiving).not.toHaveBeenCalled();
    expect(svc.rejectReceiving).not.toHaveBeenCalled();
  });
});
