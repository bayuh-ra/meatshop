import { batchesQuerySchema } from '../../../../../schema/inventory';
import { listBatches } from '../../../../../services/inventory/levels';
import { requirePermission } from '../../../../../lib/rbac/can';
import { withApi } from '../../../../../lib/http';

// Batches of one branch product that still hold stock, earliest expiry first.
export const GET = withApi(async (req) => {
  const actor = await requirePermission('inventory', 'read');
  const { branchProductId } = batchesQuerySchema.parse({ branchProductId: new URL(req.url).searchParams.get('branchProductId') ?? '' });
  return Response.json({ batches: await listBatches(actor, branchProductId) });
});
