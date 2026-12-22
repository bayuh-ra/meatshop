import { listPages } from '../../../../services/pages';
import { requirePermission } from '../../../../lib/rbac/can';
import { withApi } from '../../../../lib/http';

// Every static page, for the admin list.
export const GET = withApi(async () => {
  const actor = await requirePermission('content', 'read');
  return Response.json(await listPages(actor));
});
