import { requireRider } from '../../../../lib/auth/rider';
import { withApi } from '../../../../lib/http';
import { locationSchema } from '../../../../schema/rider-app';
import { pingLocation } from '../../../../services/rider-app';

export const POST = withApi(async (req) => {
  const me = await requireRider();
  await pingLocation(me, locationSchema.parse(await req.json().catch(() => ({}))));
  return Response.json({ ok: true });
});
