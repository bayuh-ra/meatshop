import { branchSchema } from "../../../../schema/branch";
import { createBranch, listBranches } from "../../../../services/branches";
import { requirePermission } from "../../../../lib/rbac/can";
import { withApi } from "../../../../lib/http";

export const GET = withApi(async () => {
  await requirePermission("branches", "read");
  return Response.json({ branches: await listBranches() });
});

export const POST = withApi(async (req) => {
  const actor = await requirePermission("branches", "create");
  const input = branchSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await createBranch(actor, input), { status: 201 });
});
