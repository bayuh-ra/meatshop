// App-content static pages: read and write. Persisted in the `pages` table (shop-wide, no branch).
// Access is enforced at the API layer via requirePermission('content', ...); this service validates,
// writes and audits. editPage updates the working copy silently; publishPageVersion is the deliberate
// action that bumps the version and forces re-acceptance. Every change writes one audit_logs row
// under the App content module (entity 'page').
import type { SessionUser } from '../lib/auth/session';
import { invalid, notFound } from './access/shared';
import { pageUpdateSchema } from '../schema/pages';
import {
  findPageBySlug,
  findPublicPage,
  listPageRows,
  publishPageVersionRow,
  updatePageRow,
  writePageAudit,
  type PageRow,
} from '../prisma/helper/page';

/** Every page, for the admin list. */
export function listPages(_actor: SessionUser): Promise<PageRow[]> {
  return listPageRows();
}

export async function getPage(slug: string): Promise<PageRow> {
  const page = await findPageBySlug(slug);
  if (!page) throw notFound('Page');
  return page;
}

/** The live customer-facing content for one page (null when the slug has no page). */
export function getPublicPage(slug: string): Promise<{ title: string; body: string } | null> {
  return findPublicPage(slug);
}

/** Save the working copy. Does NOT bump currentVersion, so accepted customers are not re-gated. */
export async function updatePage(actor: SessionUser, slug: string, input: unknown): Promise<PageRow> {
  const parsed = pageUpdateSchema.safeParse(input);
  if (!parsed.success) throw invalid('page', parsed.error.issues[0]?.message ?? 'Invalid page');
  const existing = await findPageBySlug(slug);
  if (!existing) throw notFound('Page');
  const d = parsed.data;
  const row = await updatePageRow(existing.id, {
    title: d.title,
    body: d.body,
    updatedById: actor.id,
  });
  await writePageAudit({
    userId: actor.id,
    action: 'update',
    entityId: existing.id,
    detail: `Page “${row.title}” updated`,
    oldValues: { title: existing.title, body: existing.body, requiresAcceptance: existing.requiresAcceptance },
    newValues: { title: row.title, body: row.body, requiresAcceptance: row.requiresAcceptance },
  });
  return row;
}

/** Deliberate re-acceptance: snapshot the current text as a new version and bump currentVersion. */
export async function publishPageVersion(actor: SessionUser, slug: string): Promise<{ version: number }> {
  const existing = await findPageBySlug(slug);
  if (!existing) throw notFound('Page');
  const version = await publishPageVersionRow(existing.id, actor.id);
  await writePageAudit({
    userId: actor.id,
    action: 'publish_version',
    entityId: existing.id,
    detail: `Page “${existing.title}” published v${version} (customers must re-accept)`,
    oldValues: { currentVersion: existing.currentVersion },
    newValues: { currentVersion: version },
  });
  return { version };
}
