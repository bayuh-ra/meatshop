import { idSchema } from '../../../../../schema/access';
import { updateLocationSchema } from '../../../../../schema/branch';
import { updateLocation } from '../../../../../services/locations';
import { requirePermission } from '../../../../../lib/rbac/can';
import { withApi } from '../../../../../lib/http';

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = withApi(async (req, { params }: Ctx) => {
  const actor = await requirePermission('branches', 'update');
  const id = idSchema.parse((await params).id);
  const input = updateLocationSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await updateLocation(actor, id, input));
});
