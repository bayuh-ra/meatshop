import { idSchema } from "../../../../../src/schemas/access";
import { deleteAction } from "../../../../../src/server/access/actions";
import { requirePermission } from "../../../../../src/server/authz/can";
import { withApi } from "../../../../../src/server/http";

type Ctx = { params: Promise<{ id: string }> };

export const DELETE = withApi(async (_req, { params }: Ctx) => {
  const actor = await requirePermission("roles", "delete");
  const id = idSchema.parse((await params).id);
  return Response.json(await deleteAction(actor, id));
});
