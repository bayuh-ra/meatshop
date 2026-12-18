import { idSchema } from '../../../../../../schema/access';
import { countLinesSchema } from '../../../../../../schema/inventory';
import { getCount, saveCountLines } from '../../../../../../services/inventory/physical-counts';
import { can, requirePermission } from '../../../../../../lib/rbac/can';
import { withApi } from '../../../../../../lib/http';

type Ctx = { params: Promise<{ id: string }> };

// One physical count with its lines.
export const GET = withApi(async (_req, { params }: Ctx) => {
  const actor = await requirePermission('inventory', 'read');
  const id = idSchema.parse((await params).id);
  return Response.json(await getCount(actor, id, await can(actor, 'products', 'read')));
});

// Save counted quantities (blank = not counted yet). 409 once the count is completed.
export const PATCH = withApi(async (req, { params }: Ctx) => {
  const actor = await requirePermission('inventory', 'update');
  const id = idSchema.parse((await params).id);
  const { lines } = countLinesSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await saveCountLines(actor, id, lines));
});
