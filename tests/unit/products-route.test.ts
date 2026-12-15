import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../lib/http';

const { requirePermission, can, svc, storage } = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  can: vi.fn(),
  svc: { listProducts: vi.fn(), getProduct: vi.fn(), createProduct: vi.fn(), updateProduct: vi.fn(), deleteProduct: vi.fn(), setOnline: vi.fn(), setOnlineMany: vi.fn(), addPhoto: vi.fn(), removePhoto: vi.fn(), reorderPhotos: vi.fn() },
  storage: { detectImageType: vi.fn(), uploadCatalogPhoto: vi.fn(), MAX_PHOTO_BYTES: 4 * 1024 * 1024 },
}));
vi.mock('../../lib/rbac/can', () => ({ requirePermission, can }));
vi.mock('../../services/products', () => svc);
vi.mock('../../lib/storage', () => storage);

import { GET, POST } from '../../app/api/admin/products/route';
import { DELETE as DELETE_ONE, GET as ONE, PATCH } from '../../app/api/admin/products/[id]/route';
import { PATCH as ONLINE_MANY } from '../../app/api/admin/products/online/route';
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

  it('GET one accepts branch_products:read, and checks the id', async () => {
    requirePermission.mockImplementation(async (m: string) => {
      if (m === 'products') throw forbidden();
      return { id: 'mgr' };
    });
    can.mockResolvedValue(false);
    svc.getProduct.mockResolvedValue({ id: ID });
    const one = (id: string) => ONE(new Request('http://localhost/x'), { params: Promise.resolve({ id }) } as never);
    const res = await one(ID);
    expect(await res.json()).toEqual({ product: { id: ID } });
    expect(svc.getProduct).toHaveBeenCalledWith({ id: 'mgr' }, ID, false); // false: no cost price
    expect((await one('nope')).status).toBe(400);
    svc.getProduct.mockResolvedValue(null);
    expect((await one(ID)).status).toBe(404);
    requirePermission.mockRejectedValue(forbidden());
    expect((await one(ID)).status).toBe(403);
  });

  it('DELETE one needs products:delete', async () => {
    const del = (id: string) => DELETE_ONE(new Request('http://localhost/x', { method: 'DELETE' }), { params: Promise.resolve({ id }) } as never);
    svc.deleteProduct.mockResolvedValue({ id: ID });
    expect((await del(ID)).status).toBe(200);
    expect(requirePermission.mock.calls).toEqual([['products', 'delete']]);
    expect(svc.deleteProduct).toHaveBeenCalledWith({ id: 'actor' }, ID);
    expect((await del('nope')).status).toBe(400);
    requirePermission.mockRejectedValue(forbidden());
    expect((await del(ID)).status).toBe(403);
    expect(svc.deleteProduct).toHaveBeenCalledTimes(1);
  });

  const NEW = { sku: 'A9', posName: 'X', name: 'X', categoryId: ID, storage: 'fresh', unit: 'kg', price: '20' };
  it('POST checks products:create and answers 201', async () => {
    svc.createProduct.mockResolvedValue({ id: ID });
    const res = await POST(json('POST', NEW), {} as never);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: ID });
    expect(requirePermission.mock.calls).toEqual([['products', 'create']]);
  });

  it('POST without permission answers 403, with bad values 400', async () => {
    expect((await POST(json('POST', { ...NEW, price: '' }), {} as never)).status).toBe(400);
    requirePermission.mockRejectedValue(forbidden());
    expect((await POST(json('POST', NEW), {} as never)).status).toBe(403);
    expect(svc.createProduct).not.toHaveBeenCalled();
  });

  it('adding one online also needs branch_products:update', async () => {
    requirePermission.mockImplementation(async (m: string) => {
      if (m === 'branch_products') throw forbidden();
      return { id: 'actor' };
    });
    const post = (online: boolean) => POST(json('POST', { ...NEW, branches: [{ branchId: BR, online }] }), {} as never);
    expect((await post(true)).status).toBe(403);
    expect(svc.createProduct).not.toHaveBeenCalled();
    expect((await post(false)).status).toBe(201);
  });

  it.each([[{ price: '20' }, 'branch_products'], [{ restockLevel: '2' }, 'inventory']])('PATCH of a branch with %o needs %s:update', async (change, module) => {
    requirePermission.mockImplementation(async (m: string) => {
      if (m === module) throw forbidden();
      return { id: 'actor' };
    });
    const res = await PATCH(json('PATCH', { branches: [{ branchId: BR, oldCents: 100, ...change }] }), { params: Promise.resolve({ id: ID }) });
    expect(res.status).toBe(403);
    expect(svc.updateProduct).not.toHaveBeenCalled();
  });

  it('showing many needs branch_products:update and valid ids', async () => {
    svc.setOnlineMany.mockResolvedValue({ changed: 1, skipped: [] });
    const send = (body: unknown) => ONLINE_MANY(json('PATCH', body), {} as never);
    expect(await (await send({ ids: [ID], branchId: BR, online: true })).json()).toEqual({ changed: 1, skipped: [] });
    expect(requirePermission.mock.calls).toEqual([['branch_products', 'update']]);
    expect(svc.setOnlineMany).toHaveBeenCalledWith({ id: 'actor' }, BR, [ID], true);
    expect((await send({ ids: [], branchId: BR, online: true })).status).toBe(400);
    expect((await send({ ids: [ID], branchId: 'x', online: true })).status).toBe(400);
    requirePermission.mockRejectedValue(forbidden());
    expect((await send({ ids: [ID], branchId: BR, online: true })).status).toBe(403);
    expect(svc.setOnlineMany).toHaveBeenCalledTimes(1);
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

  it('PATCH with a price answers 400', async () => {
    const res = await PATCH(json('PATCH', { name: 'X', priceCents: 100 }), { params: Promise.resolve({ id: ID }) });
    expect(res.status).toBe(400);
    expect((await res.json()).fields.priceCents).toEqual(['Change prices in Price Lists']);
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
