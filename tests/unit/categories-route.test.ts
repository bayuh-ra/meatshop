import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../lib/http';

const { requirePermission, svc, storage } = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  svc: {
    listCategories: vi.fn(),
    createCategory: vi.fn(),
    updateCategory: vi.fn(),
    deleteCategory: vi.fn(),
    moveCategory: vi.fn(),
  },
  storage: { uploadCatalogPhoto: vi.fn(), catalogPhotoUrl: vi.fn((k: string) => `https://cdn/${k}`) },
}));
vi.mock('../../lib/rbac/can', () => ({ requirePermission }));
vi.mock('../../services/categories', () => svc);
vi.mock('../../lib/storage', async (orig) => ({ ...(await orig<typeof import('../../lib/storage')>()), ...storage }));

import { GET, POST } from '../../app/api/admin/categories/route';
import { DELETE, PATCH } from '../../app/api/admin/categories/[id]/route';
import { POST as MOVE } from '../../app/api/admin/categories/[id]/move/route';
import { POST as PHOTO } from '../../app/api/admin/categories/photo/route';

const GOOD = '11111111-1111-4111-8111-111111111111';
const ctx = (id = GOOD) => ({ params: Promise.resolve({ id }) });
const json = (method: string, body: unknown) => new Request('http://localhost/x', { method, body: JSON.stringify(body) });
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const photo = (bytes: Uint8Array<ArrayBuffer>, name: string, type: string) => {
  const fd = new FormData();
  fd.append('file', new File([bytes], name, { type }));
  return PHOTO(new Request('http://localhost/x', { method: 'POST', body: fd }), {} as never);
};

beforeEach(() => {
  vi.clearAllMocks();
  requirePermission.mockResolvedValue({ id: 'actor' });
  svc.listCategories.mockResolvedValue([]);
  svc.createCategory.mockResolvedValue({ id: GOOD, code: '0001' });
  svc.updateCategory.mockResolvedValue({ id: GOOD });
  svc.deleteCategory.mockResolvedValue({ id: GOOD });
  svc.moveCategory.mockResolvedValue({ id: GOOD });
  storage.uploadCatalogPhoto.mockResolvedValue('categories/k.png');
});

describe('/api/admin/categories', () => {
  it('GET checks categories:read', async () => {
    const res = await GET(new Request('http://localhost/x'), {} as never);
    expect(requirePermission).toHaveBeenCalledWith('categories', 'read');
    expect(await res.json()).toEqual({ categories: [] });
  });
  it('POST checks categories:create', async () => {
    const res = await POST(json('POST', { name: 'Pork', color: '#c8151d' }), {} as never);
    expect(requirePermission).toHaveBeenCalledWith('categories', 'create');
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: GOOD, code: '0001' });
  });
  it('POST without permission answers 403', async () => {
    requirePermission.mockRejectedValue(new HttpError(403, 'FORBIDDEN', 'Not allowed'));
    const res = await POST(json('POST', { name: 'Pork', color: '#c8151d' }), {} as never);
    expect(res.status).toBe(403);
    expect(svc.createCategory).not.toHaveBeenCalled();
  });
  it('POST top-level without colour answers 400 with a color field error', async () => {
    const res = await POST(json('POST', { name: 'Pork' }), {} as never);
    expect(res.status).toBe(400);
    expect((await res.json()).fields.color).toEqual(['Pick a colour']);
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

describe('/api/admin/categories/photo', () => {
  it('photo accepts a small PNG', async () => {
    const res = await photo(PNG, 'a.png', 'image/png');
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ key: 'categories/k.png', url: 'https://cdn/categories/k.png' });
    expect(storage.uploadCatalogPhoto).toHaveBeenCalledWith('categories', expect.any(Uint8Array), 'image/png');
  });
  it('photo rejects a PDF named .jpg', async () => {
    const res = await photo(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]), 'a.jpg', 'image/jpeg');
    expect(res.status).toBe(415);
    expect(await res.json()).toMatchObject({ error: 'BAD_TYPE', message: 'Use a JPEG, PNG or WebP image' });
    expect(storage.uploadCatalogPhoto).not.toHaveBeenCalled();
  });
  it('photo rejects 4 MB + 1 byte', async () => {
    const big = new Uint8Array(4 * 1024 * 1024 + 1);
    big.set(PNG);
    const res = await photo(big, 'a.png', 'image/png');
    expect(res.status).toBe(413);
    expect(await res.json()).toMatchObject({ error: 'TOO_LARGE', message: 'Photo must be 4 MB or smaller' });
  });
  it('photo over the body limit answers 413 before reading it (12 MB phone photo)', async () => {
    const req = new Request('http://localhost/x', {
      method: 'POST',
      headers: { 'content-length': String(12 * 1024 * 1024) },
      body: 'x',
    });
    const formData = vi.spyOn(req, 'formData');
    const res = await PHOTO(req, {} as never);
    expect(res.status).toBe(413);
    expect(await res.json()).toMatchObject({ error: 'TOO_LARGE', message: 'Photo must be 4 MB or smaller' });
    expect(formData).not.toHaveBeenCalled();
  });
  it('photo without a file answers 400', async () => {
    const res = await PHOTO(new Request('http://localhost/x', { method: 'POST', body: new FormData() }), {} as never);
    expect(res.status).toBe(400);
  });
  it('photo is allowed with update when create is missing', async () => {
    requirePermission.mockImplementation(async (_m: string, a: string) => {
      if (a === 'create') throw new HttpError(403, 'FORBIDDEN', 'Not allowed');
      return { id: 'actor' };
    });
    expect((await photo(PNG, 'a.png', 'image/png')).status).toBe(201);
  });
  it('photo is 403 without create and update', async () => {
    requirePermission.mockRejectedValue(new HttpError(403, 'FORBIDDEN', 'Not allowed'));
    expect((await photo(PNG, 'a.png', 'image/png')).status).toBe(403);
  });
});
