import { idSchema } from '../../../../../schema/access';
import { requireRider } from '../../../../../lib/auth/rider';
import { withApi } from '../../../../../lib/http';
import { getMyJob } from '../../../../../services/rider-app';

type Ctx = { params: Promise<{ id: string }> };

export const GET = withApi(async (_req, { params }: Ctx) => {
  const me = await requireRider();
  const id = idSchema.parse((await params).id);
  return Response.json({ job: await getMyJob(me, id) });
});
