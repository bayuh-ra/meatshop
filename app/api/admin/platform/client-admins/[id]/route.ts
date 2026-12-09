import { idSchema } from "../../../../../../schema/access";
import { clientAdminStatusSchema } from "../../../../../../schema/platform";
import { setClientAdminStatus } from "../../../../../../services/platform/client-admins";
import { requirePlatform } from "../../../../../../lib/auth/session";
import { withApi } from "../../../../../../lib/http";

type Ctx = { params: Promise<{ id: string }> };

// LAP IT suspends or reactivates one of the shop's admin accounts.
export const PATCH = withApi(async (req, { params }: Ctx) => {
  await requirePlatform();
  const id = idSchema.parse((await params).id);
  const { status } = clientAdminStatusSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await setClientAdminStatus(id, status));
});
