import { updatePage } from '../../../../../services/pages';
import { requirePermission } from '../../../../../lib/rbac/can';
import { withApi } from '../../../../../lib/http';

type Ctx = { params: Promise<{ slug: string }> };

// Save one page's working copy. Body: { title, body, requiresAcceptance? }.
// An unknown slug 404s (the service throws notFound when no page matches).
export const PATCH = withApi(async (req, { params }: Ctx) => {
  const actor = await requirePermission('content', 'update');
  const { slug } = await params;
  return Response.json(await updatePage(actor, slug, await req.json().catch(() => ({}))));
});
