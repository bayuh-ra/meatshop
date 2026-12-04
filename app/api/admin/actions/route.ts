import { actionSchema } from "../../../../schema/access";
import { createAction, listActions } from "../../../../services/access/actions";
import { requirePermission } from "../../../../lib/rbac/can";
import { withApi } from "../../../../lib/http";

export const GET = withApi(async () => {
  await requirePermission("roles", "read");
  return Response.json({ actions: await listActions() });
});

export const POST = withApi(async (req) => {
  const actor = await requirePermission("roles", "create");
  const input = actionSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await createAction(actor, input), { status: 201 });
});
