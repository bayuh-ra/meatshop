import { idSchema } from "../../../../../../../schema/access";
import { forceLogOutClientAdmin } from "../../../../../../../services/platform/client-admins";
import { requirePlatform } from "../../../../../../../lib/auth/session";
import { withApi } from "../../../../../../../lib/http";

type Ctx = { params: Promise<{ id: string }> };

// LAP IT logs one of the shop's admins out of every device.
export const DELETE = withApi(async (_req, { params }: Ctx) => {
  await requirePlatform();
  const id = idSchema.parse((await params).id);
  return Response.json(await forceLogOutClientAdmin(id));
});
