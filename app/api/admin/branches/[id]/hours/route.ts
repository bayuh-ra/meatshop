import { idSchema } from '../../../../../../schema/access';
import { openingHoursSchema } from '../../../../../../schema/opening-hours';
import { getOpeningHours, saveOpeningHours } from '../../../../../../services/opening-hours';
import { requirePermission } from '../../../../../../lib/rbac/can';
import { withApi } from '../../../../../../lib/http';

type Ctx = { params: Promise<{ id: string }> };

export const GET = withApi(async (_req, { params }: Ctx) => {
  await requirePermission('branches', 'read');
  return Response.json({ days: await getOpeningHours(idSchema.parse((await params).id)) });
});

export const PUT = withApi(async (req, { params }: Ctx) => {
  const actor = await requirePermission('branches', 'update');
  const id = idSchema.parse((await params).id);
  const input = openingHoursSchema.parse(await req.json().catch(() => ({})));
  return Response.json({ days: await saveOpeningHours(actor, id, input) });
});
