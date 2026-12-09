import { idSchema } from '../../../../../schema/access';
import { updateCutSchema } from '../../../../../schema/cut';
import { deleteCut, updateCut } from '../../../../../services/cuts';
import { requirePermission } from '../../../../../lib/rbac/can';
import { withApi } from '../../../../../lib/http';

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = withApi(async (req, { params }: Ctx) => {
  const actor = await requirePermission('products', 'update');
  const id = idSchema.parse((await params).id);
  const input = updateCutSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await updateCut(actor, id, input));
});

export const DELETE = withApi(async (_req, { params }: Ctx) => {
  await requirePermission('products', 'delete');
  const id = idSchema.parse((await params).id);
  return Response.json(await deleteCut(id));
});
