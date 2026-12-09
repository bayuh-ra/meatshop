import { profileNameSchema } from "../../../../../schema/platform";
import { updateOwnName } from "../../../../../services/platform/profile";
import { requirePlatform } from "../../../../../lib/auth/session";
import { withApi } from "../../../../../lib/http";

// The logged-in platform account changes its own name. Nothing else is accepted.
export const PATCH = withApi(async (req) => {
  const me = await requirePlatform();
  const { name } = profileNameSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await updateOwnName(me.id, name));
});
