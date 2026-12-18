import { branchQuerySchema, startCountSchema } from '../../../../../schema/inventory';
import { listCounts, startCount } from '../../../../../services/inventory/physical-counts';
import { can, requirePermission } from '../../../../../lib/rbac/can';
import { withApi } from '../../../../../lib/http';

// Physical counts of one branch (newest first).
export const GET = withApi(async (req) => {
  const actor = await requirePermission('inventory', 'read');
  const { branchId } = branchQuerySchema.parse({ branchId: new URL(req.url).searchParams.get('branchId') ?? '' });
  return Response.json(await listCounts(actor, branchId, await can(actor, 'products', 'read')));
});

// Start count: snapshots expected quantities. 409 when a count is already in progress at the branch.
export const POST = withApi(async (req) => {
  const actor = await requirePermission('inventory', 'create');
  const { branchId } = startCountSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await startCount(actor, branchId), { status: 201 });
});
