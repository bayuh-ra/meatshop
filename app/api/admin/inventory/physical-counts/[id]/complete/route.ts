import { idSchema } from '../../../../../../../schema/access';
import { completeCountSchema } from '../../../../../../../schema/inventory';
import { completeCount } from '../../../../../../../services/inventory/physical-counts';
import { requirePermission } from '../../../../../../../lib/rbac/can';
import { withApi } from '../../../../../../../lib/http';

type Ctx = { params: Promise<{ id: string }> };

// Complete a count: saves the final lines, then turns differences into count_correction movements.
export const POST = withApi(async (req, { params }: Ctx) => {
  const actor = await requirePermission('inventory', 'update');
  const id = idSchema.parse((await params).id);
  const { lines } = completeCountSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await completeCount(actor, id, lines));
});
