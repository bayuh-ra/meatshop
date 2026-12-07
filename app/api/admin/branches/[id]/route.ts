import { idSchema } from "../../../../../schema/access";
import { updateBranchSchema } from "../../../../../schema/branch";
import { updateBranch } from "../../../../../services/branches";
import { requirePermission } from "../../../../../lib/rbac/can";
import { withApi } from "../../../../../lib/http";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = withApi(async (req, { params }: Ctx) => {
  const actor = await requirePermission("branches", "update");
  const id = idSchema.parse((await params).id);
  const input = updateBranchSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await updateBranch(actor, id, input));
});
