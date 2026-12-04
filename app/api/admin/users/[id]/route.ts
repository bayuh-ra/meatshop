import { idSchema, updateInternalUserSchema } from "../../../../../schema/access";
import { deactivateInternalUser, updateInternalUser } from "../../../../../services/access/users";
import { can, requirePermission } from "../../../../../lib/rbac/can";
import { withApi } from "../../../../../lib/http";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = withApi(async (req, { params }: Ctx) => {
  const actor = await requirePermission("users", "update");
  const id = idSchema.parse((await params).id);
  const input = updateInternalUserSchema.parse(await req.json().catch(() => ({})));
  const canDelete = await can(actor, "users", "delete");
  return Response.json(await updateInternalUser(actor, id, input, { canDelete }));
});

// Never deletes the row: the user is deactivated and their sessions end.
export const DELETE = withApi(async (_req, { params }: Ctx) => {
  const actor = await requirePermission("users", "delete");
  const id = idSchema.parse((await params).id);
  return Response.json(await deactivateInternalUser(actor, id));
});
