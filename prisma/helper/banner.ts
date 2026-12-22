// App-content banners (the `banners` table). Rules live in services/banners.ts.
import type { Prisma } from '../generated/client';
import { prisma } from '../../lib/db';

// Fields the customer card needs.
const CARD_SELECT = { id: true, title: true, subtitle: true, color: true, emoji: true, href: true } as const;

export type BannerRow = {
  id: string;
  title: string;
  subtitle: string | null;
  color: string;
  emoji: string | null;
  href: string | null;
  branchId: string | null;
  active: boolean;
  sort: number;
  branch: { id: string; name: string; code: string } | null;
};

/** Every banner for the admin list, ordered for display. */
export function listBannerRows(): Promise<BannerRow[]> {
  return prisma.banner.findMany({
    orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }],
    select: { ...CARD_SELECT, branchId: true, active: true, sort: true, branch: { select: { id: true, name: true, code: true } } },
  });
}

/** Active banners a shopper at this branch should see: that branch's plus the all-branch ones. */
export function findActiveBanners(branchId: string) {
  return prisma.banner.findMany({
    where: { active: true, OR: [{ branchId: null }, { branchId }] },
    orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }],
    select: CARD_SELECT,
  });
}

export function findBannerById(id: string) {
  return prisma.banner.findUnique({ where: { id } });
}

export function insertBanner(data: Prisma.BannerUncheckedCreateInput) {
  return prisma.banner.create({ data });
}

export function updateBannerRow(id: string, data: Prisma.BannerUncheckedUpdateInput) {
  return prisma.banner.update({ where: { id }, data });
}

export function deleteBannerRow(id: string) {
  return prisma.banner.delete({ where: { id } });
}

/** Highest sort in use, so a new banner can be appended at the end (-1 when there are none). */
export async function maxBannerSort(): Promise<number> {
  const r = await prisma.banner.aggregate({ _max: { sort: true } });
  return r._max.sort ?? -1;
}

/** Sets each banner's sort in one transaction. */
export function reorderBannerRows(order: { id: string; sort: number }[]): Promise<unknown> {
  return prisma.$transaction(order.map((o) => prisma.banner.update({ where: { id: o.id }, data: { sort: o.sort } })));
}

/** Writes one audit_logs row under the App content module. entityId is the banner's UUID. */
export async function writeBannerAudit(data: {
  userId: string;
  action: string;
  entityId: string | null;
  branchId: string | null;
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
      entity: 'banner',
      entityId: data.entityId,
      branchId: data.branchId,
      detail: data.detail,
      oldValues: data.oldValues ?? undefined,
      newValues: data.newValues ?? undefined,
    },
  });
}
