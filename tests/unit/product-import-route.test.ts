import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../lib/http';

const { requirePermission, can, svc } = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  can: vi.fn(),
  svc: { previewImport: vi.fn(), confirmImport: vi.fn() },
}));
vi.mock('../../lib/rbac/can', () => ({ requirePermission, can }));
vi.mock('../../services/product-import', () => svc);

import { POST as PREVIEW } from '../../app/api/admin/products/import/preview/route';
import { POST as CONFIRM } from '../../app/api/admin/products/import/confirm/route';

const HASH = 'a'.repeat(64);
const ROW = { code: 'A1', name: 'Ribs Pork', price: '290', unit: 'kg', storage: 'fresh', categoryId: null, newCategoryName: 'Pork' };
function upload(fields: Record<string, string | File> = {}) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  return new Request('http://localhost/x', { method: 'POST', body: fd });
}
const csv = (text = 'xCode\n') => new File([text], 'items.csv', { type: 'text/csv' });
const confirm = (o: Record<string, string | File> = {}) => CONFIRM(upload({ file: csv(), fileHash: HASH, rows: JSON.stringify([ROW]), ...o }), {} as never);

beforeEach(() => {
  vi.clearAllMocks();
  requirePermission.mockResolvedValue({ id: 'actor' });
  can.mockResolvedValue(true);
  svc.previewImport.mockResolvedValue({ fileHash: HASH });
  svc.confirmImport.mockResolvedValue({ importId: 'i', created: 1 });
});

describe('import routes', () => {
  it('preview checks products:create and passes the file', async () => {
    const res = await PREVIEW(upload({ file: csv() }), {} as never);
    expect(res.status).toBe(200);
    expect(requirePermission.mock.calls).toEqual([['products', 'create']]);
    const [file] = svc.previewImport.mock.calls[0];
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

  it('preview and confirm without permission answer 403', async () => {
    requirePermission.mockRejectedValue(new HttpError(403, 'FORBIDDEN', 'Not allowed'));
    expect((await PREVIEW(upload({ file: csv() }), {} as never)).status).toBe(403);
    expect((await confirm()).status).toBe(403);
    expect(svc.confirmImport).not.toHaveBeenCalled();
  });

  it('confirm passes the hash, the edited rows and categories:create', async () => {
    can.mockResolvedValue(false);
    expect((await confirm()).status).toBe(200);
    expect(can).toHaveBeenCalledWith({ id: 'actor' }, 'categories', 'create');
    expect(svc.confirmImport.mock.calls[0].slice(2)).toEqual([HASH, [ROW], { canCreateCategories: false }]);
  });

  it.each([
    ['no hash', { fileHash: '' }],
    ['rows that are not JSON', { rows: '{' }],
    ['no rows', { rows: '[]' }],
    ['an unknown new category', { rows: JSON.stringify([{ ...ROW, newCategoryName: 'Hacked' }]) }],
    ['an unknown storage', { rows: JSON.stringify([{ ...ROW, storage: 'oven' }]) }],
    ['the same code twice', { rows: JSON.stringify([ROW, { ...ROW, code: 'a1' }]) }],
  ])('confirm with %s answers 400', async (_l, o) => {
    expect((await confirm(o as Record<string, string>)).status).toBe(400);
    expect(svc.confirmImport).not.toHaveBeenCalled();
  });
});
