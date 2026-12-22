import { idSchema } from '../../../../../schema/access';
import { deleteBanner, updateBanner } from '../../../../../services/banners';
import { requirePermission } from '../../../../../lib/rbac/can';
import { withApi } from '../../../../../lib/http';

type Ctx = { params: Promise<{ id: string }> };

// Update one banner. Body: any subset of the banner fields.
export const PATCH = withApi(async (req, { params }: Ctx) => {
  const actor = await requirePermission('content', 'update');
  const id = idSchema.parse((await params).id);
  return Response.json(await updateBanner(actor, id, await req.json().catch(() => ({}))));
});

export const DELETE = withApi(async (_req, { params }: Ctx) => {
  const actor = await requirePermission('content', 'delete');
  const id = idSchema.parse((await params).id);
  return Response.json(await deleteBanner(actor, id));
});
