import { idSchema } from "../../../../../schema/access";
import { deleteAction } from "../../../../../services/access/actions";
import { requirePermission } from "../../../../../lib/rbac/can";
import { withApi } from "../../../../../lib/http";

type Ctx = { params: Promise<{ id: string }> };

export const DELETE = withApi(async (_req, { params }: Ctx) => {
  const actor = await requirePermission("roles", "delete");
  const id = idSchema.parse((await params).id);
  return Response.json(await deleteAction(actor, id));
});
