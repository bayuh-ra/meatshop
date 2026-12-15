import { branchQuerySchema } from '../../../../../schema/inventory';
import { listStockLevels } from '../../../../../services/inventory/levels';
import { requirePermission } from '../../../../../lib/rbac/can';
import { withApi } from '../../../../../lib/http';

// Stock levels of one branch: on hand, expired quantity, reorder point and status per product.
export const GET = withApi(async (req) => {
  const actor = await requirePermission('inventory', 'read');
  const { branchId } = branchQuerySchema.parse({ branchId: new URL(req.url).searchParams.get('branchId') ?? '' });
  return Response.json({ rows: await listStockLevels(actor, branchId) });
});
