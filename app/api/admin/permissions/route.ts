import { permissionSchema } from "../../../../schema/access";
import { createPermission, getPermissionGrid } from "../../../../services/access/permissions";
import { requirePermission } from "../../../../lib/rbac/can";
import { withApi } from "../../../../lib/http";

export const GET = withApi(async () => {
  await requirePermission("roles", "read");
  return Response.json(await getPermissionGrid());
});

export const POST = withApi(async (req) => {
  const actor = await requirePermission("roles", "create");
  const input = permissionSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await createPermission(actor, input), { status: 201 });
});
