// App-content static pages (the `pages`, `page_versions`, `page_acceptances` tables).
// Rules live in services/pages.ts; acceptance logic in lib/pages/acceptance.ts.
import type { Prisma } from '../generated/client';
import { prisma } from '../../lib/db';

export type PageRow = {
  id: string;
  slug: string;
  title: string;
  body: string;
  requiresAcceptance: boolean;
  currentVersion: number;
  updatedAt: Date;
};

const ROW_SELECT = { id: true, slug: true, title: true, body: true, requiresAcceptance: true, currentVersion: true, updatedAt: true } as const;

/** Every page for the admin list, ordered by slug. */
export function listPageRows(): Promise<PageRow[]> {
  return prisma.page.findMany({ orderBy: { slug: 'asc' }, select: ROW_SELECT });
}

export function findPageBySlug(slug: string): Promise<PageRow | null> {
  return prisma.page.findUnique({ where: { slug }, select: ROW_SELECT });
}

/** The live customer-facing content for one page. */
export function findPublicPage(slug: string): Promise<{ title: string; body: string } | null> {
  return prisma.page.findUnique({ where: { slug }, select: { title: true, body: true } });
}

export function updatePageRow(id: string, data: Prisma.PageUncheckedUpdateInput): Promise<PageRow> {
  return prisma.page.update({ where: { id }, data, select: ROW_SELECT });
}

/** Snapshot the page's current title+body as a new version and bump currentVersion. Returns the new version. */
export function publishPageVersionRow(pageId: string, publishedById: string): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const page = await tx.page.findUniqueOrThrow({ where: { id: pageId }, select: { title: true, body: true, currentVersion: true } });
    const version = page.currentVersion + 1;
    await tx.pageVersion.create({ data: { pageId, version, title: page.title, body: page.body, publishedById } });
    await tx.page.update({ where: { id: pageId }, data: { currentVersion: version, updatedById: publishedById } });
    return version;
  });
}

/** Writes one audit_logs row under the App content module. entityId is the page's UUID (null for none). */
export async function writePageAudit(data: {
  userId: string;
  action: string;
  entityId: string | null;
  detail: string;
  oldValues: Prisma.InputJsonValue | null;
  newValues: Prisma.InputJsonValue | null;
}): Promise<void> {
  const moduleId = (await prisma.module.findUnique({ where: { key: 'content' }, select: { id: true } }))?.id ?? null;
  await prisma.auditLog.create({
    data: {
      userId: data.userId,
      moduleId,
      action: data.action,
      entity: 'page',
      entityId: data.entityId,
      branchId: null,
      detail: data.detail,
      oldValues: data.oldValues ?? undefined,
      newValues: data.newValues ?? undefined,
    },
  });
}
