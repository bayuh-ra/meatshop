import { publishPageVersion } from '../../../../../../services/pages';
import { requirePermission } from '../../../../../../lib/rbac/can';
import { withApi } from '../../../../../../lib/http';

type Ctx = { params: Promise<{ slug: string }> };

// Publish a new version of one page, requiring customers to re-accept. No body.
export const POST = withApi(async (_req, { params }: Ctx) => {
  const actor = await requirePermission('content', 'update');
  const { slug } = await params;
  return Response.json(await publishPageVersion(actor, slug));
});
