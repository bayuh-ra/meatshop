import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../lib/http';

const requirePermission = vi.fn();
const getBranchAddress = vi.fn();
const saveBranchAddress = vi.fn();
vi.mock('../../lib/db', () => ({ prisma: {} }));
vi.mock('../../lib/rbac/can', () => ({ requirePermission: (m: string, a: string) => requirePermission(m, a) }));
vi.mock('../../services/branch-address', () => ({
  getBranchAddress: (id: string) => getBranchAddress(id),
  saveBranchAddress: (...args: unknown[]) => saveBranchAddress(...args),
}));

import { GET, PUT } from '../../app/api/admin/branches/[id]/address/route';

const ID = '0192f0a0-0000-7000-8000-000000000002';
const ACTOR = { id: 'user-1' };
const input = { barangayCode: '1102403001', postalCode: '8002', streetAddress: 'Rizal Ave', pin: { lat: 6.7497, lng: 125.3572 } };
const ctx = { params: Promise.resolve({ id: ID }) };
const url = `http://localhost/api/admin/branches/${ID}/address`;
const put = (body: unknown) => PUT(new Request(url, { method: 'PUT', body: JSON.stringify(body) }), ctx);

describe('/api/admin/branches/[id]/address', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requirePermission.mockResolvedValue(ACTOR);
    getBranchAddress.mockResolvedValue(null);
    saveBranchAddress.mockResolvedValue({ id: ID });
  });

  it('reads with branches:read, null when none is saved', async () => {
    const res = await GET(new Request(url), ctx);
    expect(await res.json()).toEqual({ address: null });
    expect(requirePermission).toHaveBeenCalledWith('branches', 'read');
  });

  it('saves with branches:update', async () => {
    expect((await put(input)).status).toBe(200);
    expect(requirePermission).toHaveBeenCalledWith('branches', 'update');
    expect(saveBranchAddress).toHaveBeenCalledWith(ACTOR, ID, input);
  });

  it('refuses an address without a pin and someone without permission', async () => {
    expect((await put({ ...input, pin: undefined })).status).toBe(400);
    requirePermission.mockRejectedValue(new HttpError(403, 'FORBIDDEN'));
    expect((await put(input)).status).toBe(403);
    expect(saveBranchAddress).not.toHaveBeenCalled();
  });
});
