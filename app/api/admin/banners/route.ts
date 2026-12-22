import { createBanner, listBanners } from '../../../../services/banners';
import { requirePermission } from '../../../../lib/rbac/can';
import { withApi } from '../../../../lib/http';

// Every banner, for the admin list.
export const GET = withApi(async () => {
  const actor = await requirePermission('content', 'read');
  return Response.json(await listBanners(actor));
});

// Create a banner. Body: { title, color, subtitle?, emoji?, href?, branchId?, active?, sort? }.
export const POST = withApi(async (req) => {
  const actor = await requirePermission('content', 'create');
  return Response.json(await createBanner(actor, await req.json().catch(() => ({}))), { status: 201 });
});
