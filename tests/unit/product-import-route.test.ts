import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../lib/http';

const { requirePermission, can, svc } = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  can: vi.fn(),
  svc: { previewImport: vi.fn(), confirmImport: vi.fn(), saveClassMaps: vi.fn() },
}));
vi.mock('../../lib/rbac/can', () => ({ requirePermission, can }));
vi.mock('../../services/product-import', () => svc);

import { POST as PREVIEW } from '../../app/api/admin/products/import/preview/route';
import { POST as CONFIRM } from '../../app/api/admin/products/import/confirm/route';
import { PUT as MAPS } from '../../app/api/admin/pos-class-maps/route';

const HASH = 'a'.repeat(64);
const CAT = '22222222-2222-4222-8222-222222222222';
function upload(fields: Record<string, string | File> = {}) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  return new Request('http://localhost/x', { method: 'POST', body: fd });
}
const csv = (text = 'xCode\n') => new File([text], 'items.csv', { type: 'text/csv' });

beforeEach(() => {
  vi.clearAllMocks();
  requirePermission.mockResolvedValue({ id: 'actor' });
  svc.previewImport.mockResolvedValue({ fileHash: HASH });
  svc.confirmImport.mockResolvedValue({ importId: 'i', created: 1 });
  svc.saveClassMaps.mockResolvedValue({ created: 0 });
  can.mockResolvedValue(true);
});

describe('import routes', () => {
  it('preview checks products:create and products:update', async () => {
    const res = await PREVIEW(upload({ file: csv() }), {} as never);
    expect(res.status).toBe(200);
    expect(requirePermission.mock.calls).toEqual([['products', 'create'], ['products', 'update']]);
    const [, file] = svc.previewImport.mock.calls[0];
    expect(file.name).toBe('items.csv');
    expect(new TextDecoder().decode(file.bytes)).toBe('xCode\n');
  });

  it('preview without a file answers 400', async () => {
    const res = await PREVIEW(upload(), {} as never);
    expect(res.status).toBe(400);
    expect((await res.json()).message).toBe('Choose the iBS export file');
  });

  it('preview over 2 MB answers 413', async () => {
    const res = await PREVIEW(upload({ file: csv('x'.repeat(2 * 1024 * 1024 + 1)) }), {} as never);
    expect(res.status).toBe(413);
    expect((await res.json()).message).toBe('File is over 2 MB');
  });

  it('preview without update permission answers 403', async () => {
    requirePermission.mockImplementation(async (_m: string, a: string) => {
      if (a === 'update') throw new HttpError(403, 'FORBIDDEN', 'Not allowed');
      return { id: 'actor' };
    });
    expect((await PREVIEW(upload({ file: csv() }), {} as never)).status).toBe(403);
  });

  it('confirm passes the hash', async () => {
    const res = await CONFIRM(upload({ file: csv(), fileHash: HASH }), {} as never);
    expect(res.status).toBe(200);
    expect(svc.confirmImport.mock.calls[0][2]).toBe(HASH);
  });

  it('confirm without a hash answers 400', async () => {
    expect((await CONFIRM(upload({ file: csv() }), {} as never)).status).toBe(400);
    expect(svc.confirmImport).not.toHaveBeenCalled();
  });

  it('class maps check products:update and validate', async () => {
    const put = (body: unknown) => MAPS(new Request('http://localhost/x', { method: 'PUT', body: JSON.stringify(body) }), {} as never);
    expect((await put({ maps: [{ posClass: 'PORK', categoryId: CAT, storage: 'fresh', skip: false }] })).status).toBe(200);
    expect(requirePermission).toHaveBeenCalledWith('products', 'update');
    const bad = await put({ maps: [{ posClass: 'PORK', categoryId: null, storage: null, skip: false }] });
    expect(bad.status).toBe(400);
  });

  it('class maps pass categories:create and answer created', async () => {
    svc.saveClassMaps.mockResolvedValue({ created: 2 });
    can.mockResolvedValue(false);
    const res = await MAPS(new Request('http://localhost/x', { method: 'PUT', body: JSON.stringify({ maps: [{ posClass: 'PORK', categoryId: null, storage: 'fresh', skip: false, newCategoryName: 'Pork' }] }) }), {} as never);
    expect(await res.json()).toEqual({ ok: true, created: 2 });
    expect(can).toHaveBeenCalledWith({ id: 'actor' }, 'categories', 'create');
    expect(svc.saveClassMaps.mock.calls[0][2]).toEqual({ canCreateCategories: false });
  });
});
