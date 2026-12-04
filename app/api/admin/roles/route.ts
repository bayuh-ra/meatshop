import { roleSchema } from "../../../../schema/access";
import { createRole, listRoles } from "../../../../services/access/roles";
import { requirePermission } from "../../../../lib/rbac/can";
import { withApi } from "../../../../lib/http";

export const GET = withApi(async () => {
  const actor = await requirePermission("roles", "read");
  return Response.json({ roles: await listRoles(actor) });
});

export const POST = withApi(async (req) => {
  const actor = await requirePermission("roles", "create");
  const input = roleSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await createRole(actor, input), { status: 201 });
});
