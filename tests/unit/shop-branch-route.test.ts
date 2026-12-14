import { beforeEach, describe, expect, it, vi } from 'vitest';

const { svc } = vi.hoisted(() => ({ svc: { listOfferedBranches: vi.fn() } }));
vi.mock('../../services/shop', () => svc);

import { POST } from '../../app/api/shop/branch/route';

const OFFERED = '22222222-2222-4222-8222-222222222222';
const PAUSED = '33333333-3333-4333-8333-333333333333';
const post = (body: unknown) => POST(new Request('http://localhost/api/shop/branch', { method: 'POST', body: JSON.stringify(body) }), {} as never);

beforeEach(() => {
  vi.clearAllMocks();
  svc.listOfferedBranches.mockResolvedValue([{ id: OFFERED, code: 'DIG', name: 'Digos' }]);
});

describe('POST /api/shop/branch', () => {
  it('sets the shop_branch cookie for an offered branch', async () => {
    const res = await post({ branchId: OFFERED });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    const cookie = res.headers.get('set-cookie') ?? '';
    expect(cookie).toContain(`shop_branch=${OFFERED}`);
    expect(cookie).toContain('Max-Age=31536000');
    expect(cookie).toContain('Path=/');
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
  });

  it('404 for a branch that is not offered', async () => {
    const res = await post({ branchId: PAUSED });
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe('NOT_FOUND');
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it('400 for a bad body', async () => {
    expect((await post({ branchId: 'x' })).status).toBe(400);
  });
});
