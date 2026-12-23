import { idSchema } from '../../../../../../schema/access';
import { requireRider } from '../../../../../../lib/auth/rider';
import { withApi } from '../../../../../../lib/http';
import { declineJob } from '../../../../../../services/rider-app';

type Ctx = { params: Promise<{ id: string }> };

export const POST = withApi(async (_req, { params }: Ctx) => {
  const me = await requireRider();
  await declineJob(me, idSchema.parse((await params).id));
  return Response.json({ ok: true });
});
