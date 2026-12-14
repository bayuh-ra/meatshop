import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../lib/http';

const { requirePermission, svc, storage } = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  svc: { listProducts: vi.fn(), updateProduct: vi.fn(), setOnline: vi.fn(), addPhoto: vi.fn(), removePhoto: vi.fn(), reorderPhotos: vi.fn() },
  storage: { detectImageType: vi.fn(), uploadCatalogPhoto: vi.fn(), MAX_PHOTO_BYTES: 4 * 1024 * 1024 },
}));
vi.mock('../../lib/rbac/can', () => ({ requirePermission }));
vi.mock('../../services/products', () => svc);
vi.mock('../../lib/storage', () => storage);

import { GET } from '../../app/api/admin/products/route';
import { PATCH } from '../../app/api/admin/products/[id]/route';
import { PATCH as ONLINE } from '../../app/api/admin/products/[id]/branches/[branchId]/route';
import { DELETE as DELETE_PHOTO, POST as ADD_PHOTO, PUT as ORDER_PHOTOS } from '../../app/api/admin/products/[id]/photos/route';

const ID = '11111111-1111-4111-8111-111111111111';
const BR = '33333333-3333-4333-8333-333333333333';
const PH = '44444444-4444-4444-8444-444444444444';
const json = (method: string, body: unknown) => new Request('http://localhost/x', { method, body: JSON.stringify(body) });
const forbidden = () => new HttpError(403, 'FORBIDDEN', 'Not allowed');

beforeEach(() => {
  vi.clearAllMocks();
  requirePermission.mockResolvedValue({ id: 'actor' });
  svc.listProducts.mockResolvedValue([]);
  svc.updateProduct.mockResolvedValue({ id: ID });
  svc.addPhoto.mockResolvedValue({ id: PH });
});

describe('/api/admin/products', () => {
  it('GET accepts branch_products:read when products:read is refused', async () => {
    requirePermission.mockImplementation(async (m: string) => {
      if (m === 'products') throw forbidden();
      return { id: 'mgr' };
    });
    const res = await GET(new Request('http://localhost/x'), {} as never);
    expect(res.status).toBe(200);
    expect(requirePermission).toHaveBeenCalledWith('branch_products', 'read');
  });

  it('GET refuses without either permission', async () => {
    requirePermission.mockRejectedValue(forbidden());
    expect((await GET(new Request('http://localhost/x'), {} as never)).status).toBe(403);
  });

  it('PATCH checks products:update', async () => {
    const res = await PATCH(json('PATCH', { name: 'Pork Ribs' }), { params: Promise.resolve({ id: ID }) });
    expect(res.status).toBe(200);
    expect(requirePermission).toHaveBeenCalledWith('products', 'update');
  });

  it('PATCH by a branch-only user answers 403', async () => {
    requirePermission.mockRejectedValue(forbidden());
    expect((await PATCH(json('PATCH', { name: 'X' }), { params: Promise.resolve({ id: ID }) })).status).toBe(403);
    expect(svc.updateProduct).not.toHaveBeenCalled();
  });

  it('PATCH with an iBS field answers 400', async () => {
    const res = await PATCH(json('PATCH', { name: 'X', priceCents: 100 }), { params: Promise.resolve({ id: ID }) });
    expect(res.status).toBe(400);
    expect((await res.json()).fields.priceCents).toEqual(["This comes from iBS and can't be edited here"]);
  });

  it('online switch checks branch_products:update and passes the branch', async () => {
    const res = await ONLINE(json('PATCH', { online: true }), { params: Promise.resolve({ id: ID, branchId: BR }) });
    expect(res.status).toBe(200);
    expect(requirePermission).toHaveBeenCalledWith('branch_products', 'update');
    expect(svc.setOnline).toHaveBeenCalledWith({ id: 'actor' }, ID, BR, true);
  });

  it('online switch with a bad id answers 400', async () => {
    expect((await ONLINE(json('PATCH', { online: true }), { params: Promise.resolve({ id: 'nope', branchId: BR }) })).status).toBe(400);
  });

  it('photo upload checks products:update and stores under products/', async () => {
    storage.detectImageType.mockReturnValue('image/png');
    storage.uploadCatalogPhoto.mockResolvedValue('products/x.png');
    const fd = new FormData();
    fd.append('file', new File([new Uint8Array([0x89, 0x50])], 'a.png'));
    const res = await ADD_PHOTO(new Request('http://localhost/x', { method: 'POST', body: fd }), { params: Promise.resolve({ id: ID }) });
    expect(res.status).toBe(201);
    expect(requirePermission).toHaveBeenCalledWith('products', 'update');
    expect(storage.uploadCatalogPhoto).toHaveBeenCalledWith('products', expect.any(Uint8Array), 'image/png');
    expect(svc.addPhoto).toHaveBeenCalledWith({ id: 'actor' }, ID, 'products/x.png');
  });

  it('photo delete and reorder', async () => {
    const del = await DELETE_PHOTO(new Request(`http://localhost/x?photoId=${PH}`, { method: 'DELETE' }), { params: Promise.resolve({ id: ID }) });
    expect(del.status).toBe(200);
    expect(svc.removePhoto).toHaveBeenCalledWith({ id: 'actor' }, ID, PH);
    const put = await ORDER_PHOTOS(json('PUT', { ids: [PH] }), { params: Promise.resolve({ id: ID }) });
    expect(put.status).toBe(200);
    expect(svc.reorderPhotos).toHaveBeenCalledWith({ id: 'actor' }, ID, [PH]);
  });
});
