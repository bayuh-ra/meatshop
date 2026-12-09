import { idSchema } from "../../../../../../schema/access";
import { clientAdminStatusSchema } from "../../../../../../schema/platform";
import { setSuperAdminStatus } from "../../../../../../services/platform/super-admins";
import { requirePlatform } from "../../../../../../lib/auth/session";
import { withApi } from "../../../../../../lib/http";

type Ctx = { params: Promise<{ id: string }> };

// Suspend or reactivate another LAP IT account (never your own).
export const PATCH = withApi(async (req, { params }: Ctx) => {
  const actor = await requirePlatform();
  const id = idSchema.parse((await params).id);
  const { status } = clientAdminStatusSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await setSuperAdminStatus(actor, id, status));
});
