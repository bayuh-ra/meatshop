import { createInternalUserSchema } from "../../../../schema/access";
import { createInternalUser, listInternalUsers } from "../../../../services/access/users";
import { requirePermission } from "../../../../lib/rbac/can";
import { withApi } from "../../../../lib/http";

export const GET = withApi(async () => {
  const actor = await requirePermission("users", "read");
  return Response.json({ users: await listInternalUsers(actor) });
});

export const POST = withApi(async (req) => {
  const actor = await requirePermission("users", "create");
  const input = createInternalUserSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await createInternalUser(actor, input), { status: 201 });
});
