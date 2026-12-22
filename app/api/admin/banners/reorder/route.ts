import { reorderBanners } from '../../../../../services/banners';
import { requirePermission } from '../../../../../lib/rbac/can';
import { withApi } from '../../../../../lib/http';

// Reorder banners. Body: { order: [{ id, sort }, ...] }.
export const POST = withApi(async (req) => {
  const actor = await requirePermission('content', 'update');
  return Response.json(await reorderBanners(actor, await req.json().catch(() => ({}))));
});
