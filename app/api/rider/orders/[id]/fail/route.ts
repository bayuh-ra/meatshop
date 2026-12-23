import { idSchema } from '../../../../../../schema/access';
import { requireRider } from '../../../../../../lib/auth/rider';
import { withApi } from '../../../../../../lib/http';
import { failSchema } from '../../../../../../schema/rider-app';
import { failJob } from '../../../../../../services/rider-app';

type Ctx = { params: Promise<{ id: string }> };

export const POST = withApi(async (req, { params }: Ctx) => {
  const me = await requireRider();
  const id = idSchema.parse((await params).id);
  const { reason } = failSchema.parse(await req.json().catch(() => ({})));
  await failJob(me, id, reason);
  return Response.json({ ok: true });
});
