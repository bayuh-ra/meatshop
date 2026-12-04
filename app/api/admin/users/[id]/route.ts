import { idSchema, updateInternalUserSchema } from "../../../../../src/schemas/access";
import { deactivateInternalUser, updateInternalUser } from "../../../../../src/server/access/users";
import { can, requirePermission } from "../../../../../src/server/authz/can";
import { withApi } from "../../../../../src/server/http";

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
