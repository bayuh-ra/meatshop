import { roleSchema } from "../../../../src/schemas/access";
import { createRole, listRoles } from "../../../../src/server/access/roles";
import { requirePermission } from "../../../../src/server/authz/can";
import { withApi } from "../../../../src/server/http";

export const GET = withApi(async () => {
  const actor = await requirePermission("roles", "read");
  return Response.json({ roles: await listRoles(actor) });
});

export const POST = withApi(async (req) => {
  const actor = await requirePermission("roles", "create");
  const input = roleSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await createRole(actor, input), { status: 201 });
});
