import { createSuperAdminSchema } from "../../../../../schema/platform";
import { createSuperAdmin } from "../../../../../services/platform/super-admins";
import { requirePlatform } from "../../../../../lib/auth/session";
import { withApi } from "../../../../../lib/http";

// LAP IT adds another platform account. They get the verify email and log in at /platform/login.
export const POST = withApi(async (req) => {
  const actor = await requirePlatform();
  const input = createSuperAdminSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await createSuperAdmin(actor, input), { status: 201 });
});
