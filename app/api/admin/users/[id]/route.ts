import { updateInternalUserSchema } from "../../../../../src/schemas/access";
import { deactivateInternalUser, updateInternalUser } from "../../../../../src/server/access/users";
import { requirePermission } from "../../../../../src/server/authz/can";
import { withApi } from "../../../../../src/server/http";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = withApi(async (req, { params }: Ctx) => {
  const actor = await requirePermission("users", "update");
  const { id } = await params;
  const input = updateInternalUserSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await updateInternalUser(actor, id, input));
});

// Never deletes the row: the user is deactivated and their sessions end.
export const DELETE = withApi(async (_req, { params }: Ctx) => {
  const actor = await requirePermission("users", "delete");
  const { id } = await params;
  return Response.json(await deactivateInternalUser(actor, id));
});
