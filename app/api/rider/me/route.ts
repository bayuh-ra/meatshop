import { requireRider } from '../../../../lib/auth/rider';
import { withApi } from '../../../../lib/http';
import { riderMeSchema } from '../../../../schema/rider-app';
import { toMe, updateMe } from '../../../../services/rider-app';

export const GET = withApi(async () => Response.json({ rider: toMe(await requireRider()) }));

// Online / offline and the preferred navigation app.
export const PATCH = withApi(async (req) => {
  const me = await requireRider();
  const input = riderMeSchema.parse(await req.json().catch(() => ({})));
  return Response.json({ rider: await updateMe(me, input) });
});
