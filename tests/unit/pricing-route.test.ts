import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../lib/http';

const requirePermission = vi.fn();
const svc = {
  listPriceGrid: vi.fn(),
  setPrices: vi.fn(),
  bulkPreview: vi.fn(),
  bulkApply: vi.fn(),
  listPriceHistory: vi.fn(),
};
vi.mock('../../lib/rbac/can', () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a) }));
vi.mock('../../services/pricing', () => ({
  listPriceGrid: (...a: unknown[]) => svc.listPriceGrid(...a),
  setPrices: (...a: unknown[]) => svc.setPrices(...a),
  bulkPreview: (...a: unknown[]) => svc.bulkPreview(...a),
  bulkApply: (...a: unknown[]) => svc.bulkApply(...a),
  listPriceHistory: (...a: unknown[]) => svc.listPriceHistory(...a),
}));

import { GET as gridGET } from '../../app/api/admin/pricing/route';
import { PATCH as pricesPATCH } from '../../app/api/admin/pricing/prices/route';
import { POST as previewPOST } from '../../app/api/admin/pricing/bulk/preview/route';
import { POST as bulkPOST } from '../../app/api/admin/pricing/bulk/route';
import { GET as historyGET } from '../../app/api/admin/pricing/history/route';

const ID = '11111111-1111-4111-8111-111111111111';
const ID2 = '22222222-2222-4222-8222-222222222222';
const ADMIN = { id: 'actor', userType: 'admin', status: 'active', branchId: null };
const req = (method: string, body?: unknown, url = 'http://localhost/x') =>
  new Request(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
const ctx = {} as never;
const BULK = { categoryId: null, branchId: null, direction: 'raise', mode: 'percent', amount: 10, round: 'none' };

describe('/api/admin/pricing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requirePermission.mockResolvedValue(ADMIN);
    svc.listPriceGrid.mockResolvedValue({ branches: [], rows: [] });
    svc.setPrices.mockResolvedValue({ changed: 1 });
    svc.bulkPreview.mockResolvedValue([]);
    svc.bulkApply.mockResolvedValue({ changed: 1 });
    svc.listPriceHistory.mockResolvedValue([]);
  });

  it('GET grid checks branch_products:read', async () => {
    const res = await gridGET(req('GET'), ctx);
    expect(requirePermission).toHaveBeenCalledWith('branch_products', 'read');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ branches: [], rows: [] });
    expect(svc.listPriceGrid).toHaveBeenCalledWith(ADMIN);
  });

  it('GET grid without permission answers 403', async () => {
    requirePermission.mockRejectedValue(new HttpError(403, 'FORBIDDEN', 'Not allowed'));
    expect((await gridGET(req('GET'), ctx)).status).toBe(403);
    expect(svc.listPriceGrid).not.toHaveBeenCalled();
  });

  it('PATCH prices checks branch_products:update and passes the parsed body', async () => {
    const body = { productId: ID, prices: [{ branchId: ID2, oldCents: 100, newCents: 200 }] };
    const res = await pricesPATCH(req('PATCH', body), ctx);
    expect(requirePermission).toHaveBeenCalledWith('branch_products', 'update');
    expect(res.status).toBe(200);
    expect(svc.setPrices).toHaveBeenCalledWith(ADMIN, body);
  });

  it('PATCH prices with a ₱0 price answers 400', async () => {
    const res = await pricesPATCH(req('PATCH', { productId: ID, prices: [{ branchId: ID2, oldCents: 100, newCents: 0 }] }), ctx);
    expect(res.status).toBe(400);
    expect(svc.setPrices).not.toHaveBeenCalled();
  });

  it('PATCH prices passes a 409 from the service through', async () => {
    svc.setPrices.mockRejectedValue(new HttpError(409, 'PRICE_CHANGED', 'Someone changed this price. Refresh the page.'));
    const res = await pricesPATCH(req('PATCH', { productId: ID, prices: [{ branchId: ID2, oldCents: 100, newCents: 200 }] }), ctx);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: 'PRICE_CHANGED' });
  });

  it('PATCH prices without update permission answers 403', async () => {
    requirePermission.mockRejectedValue(new HttpError(403, 'FORBIDDEN', 'Not allowed'));
    const res = await pricesPATCH(req('PATCH', { productId: ID, prices: [{ branchId: ID2, oldCents: 100, newCents: 200 }] }), ctx);
    expect(res.status).toBe(403);
    expect(svc.setPrices).not.toHaveBeenCalled();
  });

  it('POST bulk preview checks branch_products:update', async () => {
    const res = await previewPOST(req('POST', BULK), ctx);
    expect(requirePermission).toHaveBeenCalledWith('branch_products', 'update');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ lines: [] });
    expect(svc.bulkPreview).toHaveBeenCalledWith(ADMIN, BULK);
  });

  it('POST bulk preview lowering by more than 100% answers 400', async () => {
    const res = await previewPOST(req('POST', { ...BULK, direction: 'lower', amount: 120 }), ctx);
    expect(res.status).toBe(400);
    expect(svc.bulkPreview).not.toHaveBeenCalled();
  });

  it('POST bulk apply checks branch_products:update', async () => {
    const body = { lines: [{ branchProductId: ID, oldCents: 100, newCents: 110 }] };
    const res = await bulkPOST(req('POST', body), ctx);
    expect(requirePermission).toHaveBeenCalledWith('branch_products', 'update');
    expect(res.status).toBe(200);
    expect(svc.bulkApply).toHaveBeenCalledWith(ADMIN, body);
  });

  it('POST bulk apply with no lines answers 400', async () => {
    expect((await bulkPOST(req('POST', { lines: [] }), ctx)).status).toBe(400);
    expect(svc.bulkApply).not.toHaveBeenCalled();
  });

  it('GET history checks branch_products:read and passes the query', async () => {
    const res = await historyGET(req('GET', undefined, `http://localhost/x?from=2026-12-01&to=2026-12-15&branchId=${ID}`), ctx);
    expect(requirePermission).toHaveBeenCalledWith('branch_products', 'read');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ changes: [] });
    expect(svc.listPriceHistory).toHaveBeenCalledWith(ADMIN, { from: '2026-12-01', to: '2026-12-15', branchId: ID });
  });

  it('GET history with a bad date answers 400', async () => {
    expect((await historyGET(req('GET', undefined, 'http://localhost/x?from=nope&to=2026-12-15'), ctx)).status).toBe(400);
    expect(svc.listPriceHistory).not.toHaveBeenCalled();
  });
});
