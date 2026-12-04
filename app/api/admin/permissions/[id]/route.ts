import { idSchema } from "../../../../../schema/access";
import { deletePermission } from "../../../../../services/access/permissions";
import { requirePermission } from "../../../../../lib/rbac/can";
import { withApi } from "../../../../../lib/http";

type Ctx = { params: Promise<{ id: string }> };

// Also removes every role grant of this permission.
export const DELETE = withApi(async (_req, { params }: Ctx) => {
  const actor = await requirePermission("roles", "delete");
  const id = idSchema.parse((await params).id);
  return Response.json(await deletePermission(actor, id));
});
