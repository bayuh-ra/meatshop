import { idSchema } from '../../../../../schema/access';
import { updateRiderSchema } from '../../../../../schema/rider';
import { updateRider } from '../../../../../services/riders';
import { requirePermission } from '../../../../../lib/rbac/can';
import { withApi } from '../../../../../lib/http';

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = withApi(async (req, { params }: Ctx) => {
  const actor = await requirePermission('riders', 'update');
  const id = idSchema.parse((await params).id);
  const input = updateRiderSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await updateRider(actor, id, input));
});
