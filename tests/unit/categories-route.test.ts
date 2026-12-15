import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../lib/http';

const { requirePermission, svc } = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  svc: {
    listCategories: vi.fn(),
    createCategory: vi.fn(),
    updateCategory: vi.fn(),
    deleteCategory: vi.fn(),
    moveCategory: vi.fn(),
  },
}));
vi.mock('../../lib/rbac/can', () => ({ requirePermission }));
vi.mock('../../services/categories', () => svc);

import { GET, POST } from '../../app/api/admin/categories/route';
import { DELETE, PATCH } from '../../app/api/admin/categories/[id]/route';
import { POST as MOVE } from '../../app/api/admin/categories/[id]/move/route';

const GOOD = '11111111-1111-4111-8111-111111111111';
const ctx = (id = GOOD) => ({ params: Promise.resolve({ id }) });
const json = (method: string, body: unknown) => new Request('http://localhost/x', { method, body: JSON.stringify(body) });

beforeEach(() => {
  vi.clearAllMocks();
  requirePermission.mockResolvedValue({ id: 'actor' });
  svc.listCategories.mockResolvedValue([]);
  svc.createCategory.mockResolvedValue({ id: GOOD, code: '0001' });
  svc.updateCategory.mockResolvedValue({ id: GOOD });
  svc.deleteCategory.mockResolvedValue({ id: GOOD });
  svc.moveCategory.mockResolvedValue({ id: GOOD });
});

describe('/api/admin/categories', () => {
  it('GET checks categories:read', async () => {
    const res = await GET(new Request('http://localhost/x'), {} as never);
    expect(requirePermission).toHaveBeenCalledWith('categories', 'read');
    expect(await res.json()).toEqual({ categories: [] });
  });
  it('POST checks categories:create', async () => {
    const res = await POST(json('POST', { name: 'Pork' }), {} as never);
    expect(requirePermission).toHaveBeenCalledWith('categories', 'create');
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: GOOD, code: '0001' });
  });
  it('POST without permission answers 403', async () => {
    requirePermission.mockRejectedValue(new HttpError(403, 'FORBIDDEN', 'Not allowed'));
    const res = await POST(json('POST', { name: 'Pork' }), {} as never);
    expect(res.status).toBe(403);
    expect(svc.createCategory).not.toHaveBeenCalled();
  });
});

describe('/api/admin/categories/[id]', () => {
  it('PATCH with a non-UUID id answers 400', async () => {
    const res = await PATCH(json('PATCH', { name: 'B' }), ctx('nope'));
    expect(res.status).toBe(400);
    expect(svc.updateCategory).not.toHaveBeenCalled();
  });
  it('PATCH checks categories:update', async () => {
    const res = await PATCH(json('PATCH', { name: 'B' }), ctx());
    expect(requirePermission).toHaveBeenCalledWith('categories', 'update');
    expect(res.status).toBe(200);
  });
  it('DELETE checks categories:delete', async () => {
    const res = await DELETE(new Request('http://localhost/x', { method: 'DELETE' }), ctx());
    expect(requirePermission).toHaveBeenCalledWith('categories', 'delete');
    expect(svc.deleteCategory).toHaveBeenCalledWith(GOOD);
    expect(res.status).toBe(200);
  });
  it('DELETE blocked answers 409 with the message', async () => {
    svc.deleteCategory.mockRejectedValue(new HttpError(409, 'IN_USE', '5 products use this category'));
    const res = await DELETE(new Request('http://localhost/x', { method: 'DELETE' }), ctx());
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: 'IN_USE', message: '5 products use this category' });
  });
});

describe('/api/admin/categories/[id]/move', () => {
  it('move checks categories:update and passes the direction', async () => {
    const res = await MOVE(json('POST', { direction: 'up' }), ctx());
    expect(requirePermission).toHaveBeenCalledWith('categories', 'update');
    expect(svc.moveCategory).toHaveBeenCalledWith({ id: 'actor' }, GOOD, 'up');
    expect(res.status).toBe(200);
  });
  it('move rejects direction "left"', async () => {
    const res = await MOVE(json('POST', { direction: 'left' }), ctx());
    expect(res.status).toBe(400);
  });
});
