import { idSchema, updateRoleSchema } from "../../../../../schema/access";
import { deleteRole, updateRole } from "../../../../../services/access/roles";
import { requirePermission } from "../../../../../lib/rbac/can";
import { withApi } from "../../../../../lib/http";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = withApi(async (req, { params }: Ctx) => {
  const actor = await requirePermission("roles", "update");
  const id = idSchema.parse((await params).id);
  const input = updateRoleSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await updateRole(actor, id, input));
});

export const DELETE = withApi(async (_req, { params }: Ctx) => {
  const actor = await requirePermission("roles", "delete");
  const id = idSchema.parse((await params).id);
  return Response.json(await deleteRole(actor, id));
});
