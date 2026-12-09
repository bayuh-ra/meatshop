import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../lib/http';

const { requirePermission, svc } = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  svc: { listCuts: vi.fn(), createCut: vi.fn(), updateCut: vi.fn(), deleteCut: vi.fn() },
}));
vi.mock('../../lib/rbac/can', () => ({ requirePermission }));
vi.mock('../../services/cuts', () => svc);

import { GET, POST } from '../../app/api/admin/cuts/route';
import { DELETE, PATCH } from '../../app/api/admin/cuts/[id]/route';

const GOOD = '11111111-1111-4111-8111-111111111111';
const CAT = '22222222-2222-4222-8222-222222222222';
const ctx = (id = GOOD) => ({ params: Promise.resolve({ id }) });
const json = (method: string, body: unknown) => new Request('http://localhost/x', { method, body: JSON.stringify(body) });
const body = { name: 'Sliced', feeType: 'per_kg', fee: 20, prepMins: 0, categoryIds: [CAT] };

beforeEach(() => {
  vi.clearAllMocks();
  requirePermission.mockResolvedValue({ id: 'actor' });
  svc.listCuts.mockResolvedValue([]);
  svc.createCut.mockResolvedValue({ id: GOOD, code: '0001' });
  svc.updateCut.mockResolvedValue({ id: GOOD });
  svc.deleteCut.mockResolvedValue({ id: GOOD });
});

describe('/api/admin/cuts', () => {
  it('GET checks products:read', async () => {
    const res = await GET(new Request('http://localhost/x'), {} as never);
    expect(requirePermission).toHaveBeenCalledWith('products', 'read');
    expect(await res.json()).toEqual({ cuts: [] });
  });
  it('POST checks products:create and answers 201', async () => {
    const res = await POST(json('POST', body), {} as never);
    expect(requirePermission).toHaveBeenCalledWith('products', 'create');
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: GOOD, code: '0001' });
    expect(svc.createCut.mock.calls[0][1]).toMatchObject({ name: 'Sliced', fee: 20, categoryIds: [CAT] });
  });
  it('POST bad body answers 400 with field errors', async () => {
    const res = await POST(json('POST', { ...body, fee: 0 }), {} as never);
    expect(res.status).toBe(400);
    expect((await res.json()).fields.fee).toEqual(['Enter the add-on amount, or choose Free']);
    expect(svc.createCut).not.toHaveBeenCalled();
  });
  it('POST without permission answers 403', async () => {
    requirePermission.mockRejectedValue(new HttpError(403, 'FORBIDDEN', 'Not allowed'));
    expect((await POST(json('POST', body), {} as never)).status).toBe(403);
  });
});

describe('/api/admin/cuts/[id]', () => {
  it('PATCH checks products:update', async () => {
    const res = await PATCH(json('PATCH', { isActive: false }), ctx());
    expect(requirePermission).toHaveBeenCalledWith('products', 'update');
    expect(res.status).toBe(200);
    expect(svc.updateCut).toHaveBeenCalledWith({ id: 'actor' }, GOOD, { isActive: false });
  });
  it('PATCH with a bad id answers 400', async () => {
    expect((await PATCH(json('PATCH', { isActive: false }), ctx('nope'))).status).toBe(400);
  });
  it('DELETE checks products:delete', async () => {
    const res = await DELETE(new Request('http://localhost/x', { method: 'DELETE' }), ctx());
    expect(requirePermission).toHaveBeenCalledWith('products', 'delete');
    expect(await res.json()).toEqual({ id: GOOD });
  });
  it('DELETE in use answers 409 IN_USE', async () => {
    svc.deleteCut.mockRejectedValue(new HttpError(409, 'IN_USE', 'Used on 2 orders. Turn it off instead.'));
    const res = await DELETE(new Request('http://localhost/x', { method: 'DELETE' }), ctx());
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: 'IN_USE', message: 'Used on 2 orders. Turn it off instead.' });
  });
});
