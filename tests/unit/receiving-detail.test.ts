import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../lib/http';

const h = vi.hoisted(() => ({ findReceiving: vi.fn(), findRejectReason: vi.fn(), requirePermission: vi.fn() }));
vi.mock('../../lib/db', () => ({ prisma: {} }));
vi.mock('../../prisma/helper/inventory', () => ({ findReceiving: h.findReceiving, findRejectReason: h.findRejectReason }));
vi.mock('../../lib/rbac/can', () => ({ requirePermission: (...a: unknown[]) => h.requirePermission(...a) }));

import { getReceiving } from '../../services/inventory/receiving';
import { GET } from '../../app/api/admin/inventory/receivings/[id]/route';
import type { SessionUser } from '../../lib/auth/session';

const BRANCH = '11111111-1111-4111-8111-111111111111';
const ID = '33333333-3333-4333-8333-333333333333';
const staff = { id: 'a', userType: 'branch_staff', status: 'active', branchId: BRANCH } as unknown as SessionUser;
const line = (name: string, unit: string, quantity: number, unitCostCents: number) => ({
  id: name,
  quantity,
  unitCostCents,
  batchCode: null,
  expiryDate: new Date('2027-01-05T00:00:00Z'),
  branchProduct: { product: { sku: `Item-${name}`, name, unit, productImages: [] } },
});
const receiving = {
  id: ID,
  branchId: BRANCH,
  number: 'RCV-DGS-1-20261216-0001',
  receivedAt: new Date('2026-12-16T02:00:00Z'),
  receiptNo: 'OR-1',
  note: null,
  status: 'posted',
  supplier: { name: 'Digos Poultry Supply' },
  receivedBy: null,
  approvedBy: null,
  inventoryMovements: [{ createdAt: new Date('2026-12-16T03:00:00Z') }],
  // 2.5 kg at ₱200/kg and 3 packs at ₱120 each.
  receivingLines: [line('Atay', 'kg', 2500, 20000), line('Bacon', 'pack', 3, 12000)],
};

describe('getReceiving', () => {
  beforeEach(() => vi.clearAllMocks());

  it('gives each product line with its cost and expiry, and the delivery total', async () => {
    h.findReceiving.mockResolvedValue(receiving);
    const r = await getReceiving(staff, ID);
    expect(r.lines.map((l) => [l.name, l.quantity, l.totalCents, l.expiryDate])).toEqual([
      ['Atay', 2500, 50000, '2027-01-05'],
      ['Bacon', 3, 36000, '2027-01-05'],
    ]);
    expect(r).toMatchObject({ supplierName: 'Digos Poultry Supply', lineCount: 2, totalCents: 86000, status: 'posted', rejectReason: null });
    expect(r.postedAt).toBe('2026-12-16T03:00:00.000Z');
    // 02:00Z is 10:00 in Manila: the bar starts on the delivery's Manila date.
    expect(r.lines.map((l) => l.receivedDay)).toEqual(['2026-12-16', '2026-12-16']);
    expect(h.findRejectReason).not.toHaveBeenCalled();
  });

  it('a rejected delivery carries the reason and no posted time', async () => {
    h.findReceiving.mockResolvedValue({ ...receiving, status: 'rejected', inventoryMovements: [] });
    h.findRejectReason.mockResolvedValue('Too warm');
    const r = await getReceiving(staff, ID);
    expect([r.status, r.rejectReason, r.postedAt]).toEqual(['rejected', 'Too warm', null]);
  });

  it("refuses another branch's delivery", async () => {
    h.findReceiving.mockResolvedValue({ ...receiving, branchId: '22222222-2222-4222-8222-222222222222' });
    await expect(getReceiving(staff, ID)).rejects.toMatchObject({ status: 403 });
  });

  it('answers 404 when the delivery does not exist', async () => {
    h.findReceiving.mockResolvedValue(null);
    await expect(getReceiving(staff, ID)).rejects.toMatchObject({ status: 404 });
  });
});

describe('GET /api/admin/inventory/receivings/[id]', () => {
  const call = (id: string) => GET(new Request('http://localhost/x'), { params: Promise.resolve({ id }) } as never);
  beforeEach(() => {
    vi.clearAllMocks();
    h.requirePermission.mockResolvedValue({ ...staff });
    h.findReceiving.mockResolvedValue(receiving);
  });

  it('needs inventory:read and answers the delivery', async () => {
    const res = await call(ID);
    expect(h.requirePermission).toHaveBeenCalledWith('inventory', 'read');
    expect(res.status).toBe(200);
    expect((await res.json()).lines).toHaveLength(2);
  });

  it('answers 400 for a bad id and 403 without permission', async () => {
    expect((await call('nope')).status).toBe(400);
    h.requirePermission.mockRejectedValue(new HttpError(403, 'FORBIDDEN', 'Not allowed'));
    expect((await call(ID)).status).toBe(403);
  });
});
