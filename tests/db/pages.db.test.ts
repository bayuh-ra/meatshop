// Static pages seed/backfill + service against a real Postgres (the Neon "test" branch).
// Creates one throwaway customer and resets page version state in afterAll.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/db';
import type { SessionUser } from '../../lib/auth/session';
import { seedPages, backfillPageAcceptances } from '../../prisma/seed-pages';
import { updatePage, publishPageVersion, listPages } from '../../services/pages';
import { pagesOwedByUser, recordAcceptance } from '../../lib/pages/acceptance';

const TEST_EMAIL = 'pages-db-test-customer@example.com';
const TEST_USERNAME = 'pagesdbtest';
let customerId: string;
let admin: SessionUser;

beforeAll(async () => {
  await seedPages();
  const u = await prisma.user.findFirstOrThrow({ where: { userType: 'super_admin' }, select: { id: true, email: true, roleId: true } });
  admin = { id: u.id, email: u.email, userType: 'super_admin', status: 'active', roleId: u.roleId, branchId: null, roleScope: 'all_branches' };
  await prisma.user.deleteMany({ where: { OR: [{ email: TEST_EMAIL }, { username: TEST_USERNAME }] } });
  const c = await prisma.user.create({
    data: { email: TEST_EMAIL, username: TEST_USERNAME, emailVerified: true, name: 'Pages DB Test', userType: 'customer', status: 'active' },
  });
  customerId = c.id;
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { OR: [{ email: TEST_EMAIL }, { username: TEST_USERNAME }] } });
  // Reset shared page state so a re-run (and later-task tests) start from v1.
  await prisma.pageVersion.deleteMany({ where: { version: { gt: 1 } } });
  await prisma.page.updateMany({ data: { currentVersion: 1 } });
  // Undo any stray requiresAcceptance flip from a pre-fix run; terms+privacy stay required.
  await prisma.page.updateMany({ where: { slug: { notIn: ['terms', 'privacy'] } }, data: { requiresAcceptance: false } });
  await prisma.$disconnect();
});

describe('static pages seed + backfill', () => {
  it('seeds 5 pages with terms+privacy requiring acceptance', async () => {
    expect(await prisma.page.count()).toBe(5);
    expect((await prisma.page.findUnique({ where: { slug: 'terms' } }))!.requiresAcceptance).toBe(true);
    expect((await prisma.page.findUnique({ where: { slug: 'faq' } }))!.requiresAcceptance).toBe(false);
  });

  it('seeds a v1 snapshot for required pages', async () => {
    const v = await prisma.pageVersion.findFirst({ where: { page: { slug: 'terms' }, version: 1 } });
    expect(v).not.toBeNull();
  });

  it('backfills existing customers with a v1 acceptance for required pages', async () => {
    await backfillPageAcceptances();
    const count = await prisma.pageAcceptance.count({ where: { userId: customerId, page: { requiresAcceptance: true } } });
    expect(count).toBe(2);
  });
});

describe('pages service', () => {
  it('lists all five pages', async () => {
    const list = await listPages(admin);
    expect(list.map((p) => p.slug).sort()).toEqual(['about', 'contact', 'faq', 'privacy', 'terms']);
  });

  it('updatePage changes the body but not currentVersion, and audits', async () => {
    const before = (await prisma.page.findUnique({ where: { slug: 'faq' } }))!;
    await updatePage(admin, 'faq', { title: 'FAQ edited', body: '# FAQ edited' });
    const after = (await prisma.page.findUnique({ where: { slug: 'faq' } }))!;
    expect(after.body).toBe('# FAQ edited');
    expect(after.currentVersion).toBe(before.currentVersion);
    const log = await prisma.auditLog.findFirst({ where: { entity: 'page', action: 'update', entityId: after.id } });
    expect(log).not.toBeNull();
  });

  it('updatePage cannot flip requiresAcceptance — a silent save never re-gates customers', async () => {
    await updatePage(admin, 'faq', { title: 'FAQ', body: '# FAQ', requiresAcceptance: true });
    const after = (await prisma.page.findUnique({ where: { slug: 'faq' } }))!;
    expect(after.requiresAcceptance).toBe(false);
  });

  it('publishPageVersion bumps the version, snapshots the current body, and audits', async () => {
    const before = (await prisma.page.findUnique({ where: { slug: 'terms' } }))!;
    const { version } = await publishPageVersion(admin, 'terms');
    expect(version).toBe(before.currentVersion + 1);
    const after = (await prisma.page.findUnique({ where: { slug: 'terms' } }))!;
    expect(after.currentVersion).toBe(version);
    const snap = await prisma.pageVersion.findFirst({ where: { pageId: after.id, version } });
    expect(snap!.body).toBe(before.body);
    const log = await prisma.auditLog.findFirst({ where: { entity: 'page', action: 'publish_version', entityId: after.id } });
    expect(log).not.toBeNull();
  });
});

describe('acceptance gate logic', () => {
  const EMAIL2 = 'pages-db-test-customer2@example.com';
  const USER2 = 'pagesdbtest2';
  let c2: string;
  let termsId: string;
  let privacyId: string;
  let faqId: string;

  beforeAll(async () => {
    await prisma.user.deleteMany({ where: { OR: [{ email: EMAIL2 }, { username: USER2 }] } });
    const u = await prisma.user.create({ data: { email: EMAIL2, username: USER2, emailVerified: true, name: 'C2', userType: 'customer', status: 'active' } });
    c2 = u.id;
    termsId = (await prisma.page.findUniqueOrThrow({ where: { slug: 'terms' }, select: { id: true } })).id;
    privacyId = (await prisma.page.findUniqueOrThrow({ where: { slug: 'privacy' }, select: { id: true } })).id;
    faqId = (await prisma.page.findUniqueOrThrow({ where: { slug: 'faq' }, select: { id: true } })).id;
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { OR: [{ email: EMAIL2 }, { username: USER2 }] } });
  });

  it('owes both required pages before accepting, then nothing after', async () => {
    const owed0 = await pagesOwedByUser(c2);
    expect(owed0.map((p) => p.slug).sort()).toEqual(['privacy', 'terms']);
    await recordAcceptance(c2, owed0.map((p) => p.id));
    expect(await pagesOwedByUser(c2)).toHaveLength(0);
  });

  it('owes again after a deliberate version bump, clears after re-accepting', async () => {
    await publishPageVersion(admin, 'terms');
    expect((await pagesOwedByUser(c2)).map((p) => p.slug)).toEqual(['terms']);
    await recordAcceptance(c2, [termsId]);
    expect(await pagesOwedByUser(c2)).toHaveLength(0);
  });

  it('a silent edit (Save) does not re-gate an accepted customer', async () => {
    await updatePage(admin, 'privacy', { title: 'Privacy Policy', body: '# Privacy edited silently' });
    expect((await pagesOwedByUser(c2)).map((p) => p.slug)).not.toContain('privacy');
  });

  it('recordAcceptance is idempotent for the same page+version', async () => {
    await recordAcceptance(c2, [termsId]);
    await recordAcceptance(c2, [termsId]);
    const v = (await prisma.page.findUniqueOrThrow({ where: { id: termsId }, select: { currentVersion: true } })).currentVersion;
    const n = await prisma.pageAcceptance.count({ where: { userId: c2, pageId: termsId, version: v } });
    expect(n).toBe(1);
  });

  it('never owes a non-required page', async () => {
    expect((await pagesOwedByUser(c2)).map((p) => p.id)).not.toContain(faqId);
  });
});
