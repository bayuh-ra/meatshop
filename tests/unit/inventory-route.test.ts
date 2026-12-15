import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../lib/http';

const requirePermission = vi.fn();
const svc = {
  listStockLevels: vi.fn(),
  listBatches: vi.fn(),
  adjustStock: vi.fn(),
  writeOffExpired: vi.fn(),
  setReorderPoint: vi.fn(),
  listMovements: vi.fn(),
};
vi.mock('../../lib/rbac/can', () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a) }));
vi.mock('../../services/inventory/levels', () => ({
  listStockLevels: (...a: unknown[]) => svc.listStockLevels(...a),
  listBatches: (...a: unknown[]) => svc.listBatches(...a),
  adjustStock: (...a: unknown[]) => svc.adjustStock(...a),
  writeOffExpired: (...a: unknown[]) => svc.writeOffExpired(...a),
  setReorderPoint: (...a: unknown[]) => svc.setReorderPoint(...a),
}));
vi.mock('../../services/inventory/movements', () => ({
  listMovements: (...a: unknown[]) => svc.listMovements(...a),
}));

import { GET as levelsGET } from '../../app/api/admin/inventory/levels/route';
import { GET as batchesGET } from '../../app/api/admin/inventory/batches/route';
import { POST as adjustPOST } from '../../app/api/admin/inventory/adjust/route';
import { POST as writeOffPOST } from '../../app/api/admin/inventory/write-off/route';
import { PATCH as reorderPATCH } from '../../app/api/admin/inventory/reorder-point/route';
import { GET as movementsGET } from '../../app/api/admin/inventory/movements/route';

const ID = '11111111-1111-4111-8111-111111111111';
const ADMIN = { id: 'actor', userType: 'admin', status: 'active', branchId: null };
const req = (method: string, body?: unknown, url = 'http://localhost/x') =>
  new Request(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
const ctx = {} as never;
const forbidden = () => new HttpError(403, 'FORBIDDEN', 'Not allowed');
const ADJUST = { branchProductId: ID, direction: 'add', quantity: '2', reasonType: 'adjustment', note: 'Found', expiryDate: '2026-12-31' };

describe('/api/admin/inventory', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requirePermission.mockResolvedValue(ADMIN);
    svc.listStockLevels.mockResolvedValue([]);
    svc.listBatches.mockResolvedValue([]);
    svc.adjustStock.mockResolvedValue({ branchProductId: ID });
    svc.writeOffExpired.mockResolvedValue({ quantity: 500 });
    svc.setReorderPoint.mockResolvedValue({ branchProductId: ID });
    svc.listMovements.mockResolvedValue([]);
  });

  it('GET levels checks inventory:read and passes the branch', async () => {
    const res = await levelsGET(req('GET', undefined, `http://localhost/x?branchId=${ID}`), ctx);
    expect(requirePermission).toHaveBeenCalledWith('inventory', 'read');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ rows: [] });
    expect(svc.listStockLevels).toHaveBeenCalledWith(ADMIN, ID);
  });

  it('GET levels without a branch id answers 400', async () => {
    expect((await levelsGET(req('GET'), ctx)).status).toBe(400);
    expect(svc.listStockLevels).not.toHaveBeenCalled();
  });

  it('GET levels without permission answers 403', async () => {
    requirePermission.mockRejectedValue(forbidden());
    expect((await levelsGET(req('GET', undefined, `http://localhost/x?branchId=${ID}`), ctx)).status).toBe(403);
    expect(svc.listStockLevels).not.toHaveBeenCalled();
  });

  it('GET batches checks inventory:read', async () => {
    const res = await batchesGET(req('GET', undefined, `http://localhost/x?branchProductId=${ID}`), ctx);
    expect(requirePermission).toHaveBeenCalledWith('inventory', 'read');
    expect(await res.json()).toEqual({ batches: [] });
    expect(svc.listBatches).toHaveBeenCalledWith(ADMIN, ID);
  });

  it('POST adjust checks inventory:update and passes the parsed body', async () => {
    const res = await adjustPOST(req('POST', ADJUST), ctx);
    expect(requirePermission).toHaveBeenCalledWith('inventory', 'update');
    expect(res.status).toBe(200);
    expect(svc.adjustStock).toHaveBeenCalledWith(ADMIN, ADJUST);
  });

  it('POST adjust adding without an expiry date answers 400', async () => {
    const body: Partial<typeof ADJUST> = { ...ADJUST };
    delete body.expiryDate;
    expect((await adjustPOST(req('POST', body), ctx)).status).toBe(400);
    expect(svc.adjustStock).not.toHaveBeenCalled();
  });

  it('POST adjust passes a 409 NOT_ENOUGH_STOCK through', async () => {
    svc.adjustStock.mockRejectedValue(new HttpError(409, 'NOT_ENOUGH_STOCK', 'Pork Belly: only 1.3 kg left'));
    const res = await adjustPOST(req('POST', { ...ADJUST, direction: 'remove' }), ctx);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: 'NOT_ENOUGH_STOCK', message: 'Pork Belly: only 1.3 kg left' });
  });

  it('POST adjust without update permission answers 403', async () => {
    requirePermission.mockRejectedValue(forbidden());
    expect((await adjustPOST(req('POST', ADJUST), ctx)).status).toBe(403);
    expect(svc.adjustStock).not.toHaveBeenCalled();
  });

  it('POST write-off checks inventory:update', async () => {
    const res = await writeOffPOST(req('POST', { branchProductId: ID }), ctx);
    expect(requirePermission).toHaveBeenCalledWith('inventory', 'update');
    expect(await res.json()).toEqual({ quantity: 500 });
    expect(svc.writeOffExpired).toHaveBeenCalledWith(ADMIN, { branchProductId: ID });
  });

  it('PATCH reorder-point checks inventory:update', async () => {
    const res = await reorderPATCH(req('PATCH', { branchProductId: ID, reorderPoint: '1.5' }), ctx);
    expect(requirePermission).toHaveBeenCalledWith('inventory', 'update');
    expect(res.status).toBe(200);
    expect(svc.setReorderPoint).toHaveBeenCalledWith(ADMIN, { branchProductId: ID, reorderPoint: '1.5' });
  });

  it('PATCH reorder-point with a bad id answers 400', async () => {
    expect((await reorderPATCH(req('PATCH', { branchProductId: 'x', reorderPoint: '1' }), ctx)).status).toBe(400);
  });

  it('GET movements checks inventory:read and passes the filters', async () => {
    const res = await movementsGET(req('GET', undefined, `http://localhost/x?branchId=${ID}&type=wastage&from=2026-12-01&to=2026-12-15&q=belly&hideSales=true`), ctx);
    expect(requirePermission).toHaveBeenCalledWith('inventory', 'read');
    expect(await res.json()).toEqual({ movements: [] });
    expect(svc.listMovements).toHaveBeenCalledWith(ADMIN, { branchId: ID, type: 'wastage', from: '2026-12-01', to: '2026-12-15', q: 'belly', hideSales: true });
  });

  it('GET movements with a bad date answers 400', async () => {
    expect((await movementsGET(req('GET', undefined, `http://localhost/x?branchId=${ID}&from=nope`), ctx)).status).toBe(400);
    expect(svc.listMovements).not.toHaveBeenCalled();
  });
});
