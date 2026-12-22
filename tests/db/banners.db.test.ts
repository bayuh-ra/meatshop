// Banners service against a real Postgres (the Neon "test" branch).
// Creates banners during the run and removes them (and their audit rows) in afterAll.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/db';
import type { SessionUser } from '../../lib/auth/session';
import { createBanner, listActiveBanners, listBanners, reorderBanners } from '../../services/banners';
import { GRADIENTS } from '../../schema/banners';

const START = new Date();
const G = GRADIENTS[0].value;
let admin: SessionUser;
let branchA: string;
let branchB: string;

beforeAll(async () => {
  const u = await prisma.user.findFirstOrThrow({ where: { userType: 'super_admin' }, select: { id: true, email: true, roleId: true } });
  admin = { id: u.id, email: u.email, userType: 'super_admin', status: 'active', roleId: u.roleId, branchId: null, roleScope: 'all_branches' };
  const branches = await prisma.branch.findMany({ take: 2, select: { id: true }, orderBy: { createdAt: 'asc' } });
  branchA = branches[0].id;
  branchB = branches[1].id;
});

afterAll(async () => {
  await prisma.banner.deleteMany({ where: { createdAt: { gte: START } } });
  await prisma.auditLog.deleteMany({ where: { entity: 'banner', createdAt: { gte: START } } });
  await prisma.$disconnect();
});

describe('banners service against a real database', () => {
  it('creates a global banner and reads it back in the admin list', async () => {
    const row = await createBanner(admin, { title: 'DB Test Payday', color: G });
    const found = (await listBanners(admin)).find((b) => b.id === row.id)!;
    expect(found.title).toBe('DB Test Payday');
    expect(found.branchId).toBeNull();
    expect(found.active).toBe(true);
  });

  it('writes an audit row (entity banner, matching entityId) for a create', async () => {
    const row = await createBanner(admin, { title: 'DB Test Audit', color: G });
    const log = await prisma.auditLog.findFirst({ where: { entity: 'banner', action: 'create', entityId: row.id } });
    expect(log).not.toBeNull();
    expect(log!.entityId).toBe(row.id);
  });

  it('shows active global + same-branch banners but not inactive or another branch', async () => {
    await createBanner(admin, { title: 'DB Global Active', color: G });
    await createBanner(admin, { title: 'DB Branch A', color: G, branchId: branchA });
    await createBanner(admin, { title: 'DB Branch B', color: G, branchId: branchB });
    await createBanner(admin, { title: 'DB Hidden', color: G, active: false });

    const titles = (await listActiveBanners(branchA)).map((x) => x.title);
    expect(titles).toContain('DB Global Active');
    expect(titles).toContain('DB Branch A');
    expect(titles).not.toContain('DB Branch B');
    expect(titles).not.toContain('DB Hidden');
  });

  it('rejects a banner targeting a non-existent branch', async () => {
    await expect(
      createBanner(admin, { title: 'DB Bad Branch', color: G, branchId: '00000000-0000-4000-8000-0000000000ff' }),
    ).rejects.toThrow();
  });

  it('rejects an external href', async () => {
    await expect(createBanner(admin, { title: 'DB Bad Link', color: G, href: 'https://evil.example.com' })).rejects.toThrow();
  });

  it('reorders banners and writes an audit row', async () => {
    const x = await createBanner(admin, { title: 'DB Reorder 1', color: G });
    const y = await createBanner(admin, { title: 'DB Reorder 2', color: G });
    await reorderBanners(admin, { order: [{ id: y.id, sort: 0 }, { id: x.id, sort: 1 }] });
    const yRow = await prisma.banner.findUnique({ where: { id: y.id } });
    expect(yRow!.sort).toBe(0);
    const log = await prisma.auditLog.findFirst({
      where: { entity: 'banner', action: 'reorder', createdAt: { gte: START } },
      orderBy: { createdAt: 'desc' },
    });
    expect(log).not.toBeNull();
  });

  it('rejects a reorder referencing a deleted banner with a clean error, not a 500', async () => {
    const x = await createBanner(admin, { title: 'DB Reorder Race', color: G });
    await expect(
      reorderBanners(admin, { order: [{ id: x.id, sort: 0 }, { id: '00000000-0000-4000-8000-0000000000aa', sort: 1 }] }),
    ).rejects.toThrow(/no longer exists/i);
  });
});
