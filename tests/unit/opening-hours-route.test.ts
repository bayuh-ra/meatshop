import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../lib/http';

const requirePermission = vi.fn();
const getOpeningHours = vi.fn();
const saveOpeningHours = vi.fn();
vi.mock('../../lib/db', () => ({ prisma: {} }));
vi.mock('../../lib/rbac/can', () => ({ requirePermission: (m: string, a: string) => requirePermission(m, a) }));
vi.mock('../../services/opening-hours', () => ({
  getOpeningHours: (id: string) => getOpeningHours(id),
  saveOpeningHours: (...args: unknown[]) => saveOpeningHours(...args),
}));

import { GET, PUT } from '../../app/api/admin/branches/[id]/hours/route';

const ID = '0192f0a0-0000-7000-8000-000000000002';
const ACTOR = { id: 'user-1' };
const days = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, closed: false, open: '08:00', close: '18:00' }));
const ctx = { params: Promise.resolve({ id: ID }) };
const url = `http://localhost/api/admin/branches/${ID}/hours`;
const put = (body: unknown) => PUT(new Request(url, { method: 'PUT', body: JSON.stringify(body) }), ctx);

describe('/api/admin/branches/[id]/hours', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requirePermission.mockResolvedValue(ACTOR);
    getOpeningHours.mockResolvedValue(days);
    saveOpeningHours.mockResolvedValue(days);
  });

  it('reads with branches:read', async () => {
    const res = await GET(new Request(url), ctx);
    expect(await res.json()).toEqual({ days });
    expect(requirePermission).toHaveBeenCalledWith('branches', 'read');
  });

  it('saves with branches:update', async () => {
    expect((await put({ days })).status).toBe(200);
    expect(requirePermission).toHaveBeenCalledWith('branches', 'update');
    expect(saveOpeningHours).toHaveBeenCalledWith(ACTOR, ID, { days });
  });

  it('refuses a bad week and someone without permission', async () => {
    expect((await put({ days: days.slice(1) })).status).toBe(400);
    requirePermission.mockRejectedValue(new HttpError(403, 'FORBIDDEN'));
    expect((await put({ days })).status).toBe(403);
    expect(saveOpeningHours).not.toHaveBeenCalled();
  });
});
