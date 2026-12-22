// Re-acceptance gate logic. A customer "owes" a required page when their highest accepted version
// is below the page's currentVersion (or they have never accepted it). recordAcceptance writes one
// row per page at the page's current version, pointing at that version's immutable snapshot.
import { prisma } from '../db';

export type OwedPage = { id: string; slug: string; title: string; body: string; currentVersion: number };

export async function pagesOwedByUser(userId: string): Promise<OwedPage[]> {
  const required = await prisma.page.findMany({
    where: { requiresAcceptance: true },
    select: { id: true, slug: true, title: true, body: true, currentVersion: true },
  });
  if (required.length === 0) return [];
  const accepted = await prisma.pageAcceptance.groupBy({
    by: ['pageId'],
    where: { userId, pageId: { in: required.map((p) => p.id) } },
    _max: { version: true },
  });
  const maxByPage = new Map(accepted.map((a) => [a.pageId, a._max.version ?? 0]));
  return required.filter((p) => (maxByPage.get(p.id) ?? 0) < p.currentVersion);
}

export async function recordAcceptance(userId: string, pageIds: string[]): Promise<void> {
  if (pageIds.length === 0) return;
  const pages = await prisma.page.findMany({ where: { id: { in: pageIds } }, select: { id: true, currentVersion: true } });
  const data = [];
  for (const p of pages) {
    const snap = await prisma.pageVersion.findUnique({
      where: { pageId_version: { pageId: p.id, version: p.currentVersion } },
      select: { id: true },
    });
    data.push({ userId, pageId: p.id, version: p.currentVersion, pageVersionId: snap?.id ?? null });
  }
  await prisma.pageAcceptance.createMany({ data, skipDuplicates: true });
}
