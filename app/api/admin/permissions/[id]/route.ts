import { idSchema } from "../../../../../src/schemas/access";
import { deletePermission } from "../../../../../src/server/access/permissions";
import { requirePermission } from "../../../../../src/server/authz/can";
import { withApi } from "../../../../../src/server/http";

type Ctx = { params: Promise<{ id: string }> };

// Also removes every role grant of this permission.
export const DELETE = withApi(async (_req, { params }: Ctx) => {
  const actor = await requirePermission("roles", "delete");
  const id = idSchema.parse((await params).id);
  return Response.json(await deletePermission(actor, id));
});
