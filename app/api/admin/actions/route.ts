import { actionSchema } from "../../../../src/schemas/access";
import { createAction, listActions } from "../../../../src/server/access/actions";
import { requirePermission } from "../../../../src/server/authz/can";
import { withApi } from "../../../../src/server/http";

export const GET = withApi(async () => {
  await requirePermission("roles", "read");
  return Response.json({ actions: await listActions() });
});

export const POST = withApi(async (req) => {
  const actor = await requirePermission("roles", "create");
  const input = actionSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await createAction(actor, input), { status: 201 });
});
