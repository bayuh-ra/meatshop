import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../lib/http';

const requirePermission = vi.fn();
const can = vi.fn();
const svc = { listCounts: vi.fn(), startCount: vi.fn(), getCount: vi.fn(), saveCountLines: vi.fn(), completeCount: vi.fn() };
vi.mock('../../lib/rbac/can', () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a), can: (...a: unknown[]) => can(...a) }));
vi.mock('../../services/inventory/physical-counts', () => ({
  listCounts: (...a: unknown[]) => svc.listCounts(...a),
  startCount: (...a: unknown[]) => svc.startCount(...a),
  getCount: (...a: unknown[]) => svc.getCount(...a),
  saveCountLines: (...a: unknown[]) => svc.saveCountLines(...a),
  completeCount: (...a: unknown[]) => svc.completeCount(...a),
}));

import { GET as LIST, POST as START } from '../../app/api/admin/inventory/physical-counts/route';
import { GET as VIEW, PATCH as SAVE } from '../../app/api/admin/inventory/physical-counts/[id]/route';
import { POST as COMPLETE } from '../../app/api/admin/inventory/physical-counts/[id]/complete/route';

const ID = '11111111-1111-4111-8111-111111111111';
const ACTOR = { id: 'actor', userType: 'admin', status: 'active', branchId: null };
const LINES = { lines: [{ branchProductId: ID, counted: '1.5' }] };
const req = (method: string, body?: unknown, url = 'http://localhost/x') => new Request(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
const noCtx = {} as never;
const ctx = (id = ID) => ({ params: Promise.resolve({ id }) }) as never;

describe('/api/admin/inventory/physical-counts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requirePermission.mockResolvedValue(ACTOR);
    can.mockResolvedValue(false);
    svc.listCounts.mockResolvedValue({ counts: [] });
    svc.startCount.mockResolvedValue({ id: ID });
    svc.getCount.mockResolvedValue({ id: ID, lines: [] });
    svc.saveCountLines.mockResolvedValue({ id: ID });
    svc.completeCount.mockResolvedValue({ id: ID, corrections: 0 });
  });

  it('GET list needs inventory:read and a branch id', async () => {
    const res = await LIST(req('GET', undefined, `http://localhost/x?branchId=${ID}`), noCtx);
    expect(requirePermission).toHaveBeenCalledWith('inventory', 'read');
    expect(res.status).toBe(200);
    expect(can).toHaveBeenCalledWith(ACTOR, 'products', 'read'); // who may see costs
    expect(svc.listCounts).toHaveBeenCalledWith(ACTOR, ID, false);
    expect((await LIST(req('GET'), noCtx)).status).toBe(400);
  });

  it('POST start needs inventory:create and answers 201', async () => {
    const res = await START(req('POST', { branchId: ID }), noCtx);
    expect(requirePermission).toHaveBeenCalledWith('inventory', 'create');
    expect(res.status).toBe(201);
    expect(svc.startCount).toHaveBeenCalledWith(ACTOR, ID);
    expect((await START(req('POST', {}), noCtx)).status).toBe(400);
  });

  it('GET one count needs inventory:read; a bad id answers 400', async () => {
    expect((await VIEW(req('GET'), ctx())).status).toBe(200);
    expect(requirePermission).toHaveBeenCalledWith('inventory', 'read');
    expect(svc.getCount).toHaveBeenCalledWith(ACTOR, ID, false);
    expect((await VIEW(req('GET'), ctx('nope'))).status).toBe(400);
  });

  it('PATCH lines needs inventory:update', async () => {
    const res = await SAVE(req('PATCH', LINES), ctx());
    expect(requirePermission).toHaveBeenCalledWith('inventory', 'update');
    expect(res.status).toBe(200);
    expect(svc.saveCountLines).toHaveBeenCalledWith(ACTOR, ID, LINES.lines);
    expect((await SAVE(req('PATCH', { lines: [{ branchProductId: ID, counted: 'abc' }] }), ctx())).status).toBe(400);
  });

  it('POST complete needs inventory:update and passes the final lines', async () => {
    const res = await COMPLETE(req('POST', LINES), ctx());
    expect(requirePermission).toHaveBeenCalledWith('inventory', 'update');
    expect(res.status).toBe(200);
    expect(svc.completeCount).toHaveBeenCalledWith(ACTOR, ID, LINES.lines);
  });

  it('without permission answers 403 and the service is not called', async () => {
    requirePermission.mockRejectedValue(new HttpError(403, 'FORBIDDEN', 'Not allowed'));
    expect((await START(req('POST', { branchId: ID }), noCtx)).status).toBe(403);
    expect((await COMPLETE(req('POST', {}), ctx())).status).toBe(403);
    expect(svc.startCount).not.toHaveBeenCalled();
    expect(svc.completeCount).not.toHaveBeenCalled();
  });
});
