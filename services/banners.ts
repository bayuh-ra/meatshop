// App-content banners: read and write. Persisted in the `banners` table, targeted at all
// branches (branchId null) or one branch. Access is enforced at the API layer via
// requirePermission('content', ...); this service validates, writes and audits.
// Every change writes one audit_logs row under the App content module (entity 'banner').
import type { SessionUser } from '../lib/auth/session';
import { invalid, isRecordNotFound, notFound } from './access/shared';
import { bannerCreateSchema, bannerUpdateSchema, reorderSchema } from '../schema/banners';
import {
  deleteBannerRow,
  findActiveBanners,
  findBannerById,
  insertBanner,
  listBannerRows,
  maxBannerSort,
  reorderBannerRows,
  updateBannerRow,
  writeBannerAudit,
  type BannerRow,
} from '../prisma/helper/banner';
import { findBranchById } from '../prisma/helper/user';

export type BannerView = { id: string; title: string; subtitle: string | null; color: string; emoji: string | null; href: string | null };

type Snapshot = { title: string; subtitle: string | null; color: string; emoji: string | null; href: string | null; branchId: string | null; active: boolean; sort: number };
const snapshot = (b: Snapshot) => ({ title: b.title, subtitle: b.subtitle, color: b.color, emoji: b.emoji, href: b.href, branchId: b.branchId, active: b.active, sort: b.sort });

async function assertBranchExists(branchId: string | null | undefined): Promise<void> {
  if (!branchId) return;
  if (!(await findBranchById(branchId))) throw invalid('branchId', 'Branch not found');
}

/** Every banner, for the admin list. */
export function listBanners(_actor: SessionUser): Promise<BannerRow[]> {
  return listBannerRows();
}

/** Active banners a shopper at this branch should see (that branch's plus all-branch ones). */
export function listActiveBanners(branchId: string): Promise<BannerView[]> {
  return findActiveBanners(branchId);
}

export async function createBanner(actor: SessionUser, input: unknown): Promise<Snapshot & { id: string }> {
  const parsed = bannerCreateSchema.safeParse(input);
  if (!parsed.success) throw invalid('banner', parsed.error.issues[0]?.message ?? 'Invalid banner');
  const d = parsed.data;
  await assertBranchExists(d.branchId);

  const sort = d.sort ?? (await maxBannerSort()) + 1;
  const row = await insertBanner({
    title: d.title,
    subtitle: d.subtitle ?? null,
    color: d.color,
    emoji: d.emoji ?? null,
    href: d.href ?? null,
    branchId: d.branchId ?? null,
    active: d.active,
    sort,
    updatedById: actor.id,
  });

  await writeBannerAudit({
    userId: actor.id,
    action: 'create',
    entityId: row.id,
    branchId: row.branchId,
    detail: `Banner “${row.title}”${row.branchId ? ' (branch)' : ''}`,
    oldValues: null,
    newValues: snapshot(row),
  });
  return row;
}

export async function updateBanner(actor: SessionUser, id: string, input: unknown): Promise<Snapshot & { id: string }> {
  const parsed = bannerUpdateSchema.safeParse(input);
  if (!parsed.success) throw invalid('banner', parsed.error.issues[0]?.message ?? 'Invalid banner');
  const existing = await findBannerById(id);
  if (!existing) throw notFound('Banner');
  const d = parsed.data;
  if (d.branchId !== undefined) await assertBranchExists(d.branchId);

  const row = await updateBannerRow(id, { ...d, updatedById: actor.id });
  await writeBannerAudit({
    userId: actor.id,
    action: 'update',
    entityId: id,
    branchId: row.branchId,
    detail: `Banner “${row.title}” updated`,
    oldValues: snapshot(existing),
    newValues: snapshot(row),
  });
  return row;
}

export async function deleteBanner(actor: SessionUser, id: string): Promise<{ id: string }> {
  const existing = await findBannerById(id);
  if (!existing) throw notFound('Banner');
  await deleteBannerRow(id);
  await writeBannerAudit({
    userId: actor.id,
    action: 'delete',
    entityId: id,
    branchId: existing.branchId,
    detail: `Banner “${existing.title}” deleted`,
    oldValues: snapshot(existing),
    newValues: null,
  });
  return { id };
}

export async function reorderBanners(actor: SessionUser, input: unknown): Promise<{ count: number }> {
  const parsed = reorderSchema.safeParse(input);
  if (!parsed.success) throw invalid('order', parsed.error.issues[0]?.message ?? 'Invalid order');
  try {
    await reorderBannerRows(parsed.data.order);
  } catch (e) {
    // A banner in the list was deleted by someone else since the admin loaded the page.
    if (isRecordNotFound(e)) throw invalid('order', 'A banner in this order no longer exists. Refresh and try again.');
    throw e;
  }
  await writeBannerAudit({
    userId: actor.id,
    action: 'reorder',
    entityId: null,
    branchId: null,
    detail: `Reordered ${parsed.data.order.length} banners`,
    oldValues: null,
    newValues: { order: parsed.data.order },
  });
  return { count: parsed.data.order.length };
}
