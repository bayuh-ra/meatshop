import { permissionSchema } from "../../../../src/schemas/access";
import { createPermission, getPermissionGrid } from "../../../../src/server/access/permissions";
import { requirePermission } from "../../../../src/server/authz/can";
import { withApi } from "../../../../src/server/http";

export const GET = withApi(async () => {
  await requirePermission("roles", "read");
  return Response.json(await getPermissionGrid());
});

export const POST = withApi(async (req) => {
  const actor = await requirePermission("roles", "create");
  const input = permissionSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await createPermission(actor, input), { status: 201 });
});
