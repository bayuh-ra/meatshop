import { listPriceGrid } from '../../../../services/pricing';
import { requirePermission } from '../../../../lib/rbac/can';
import { withApi } from '../../../../lib/http';

// Price grid: one row per product, one price per branch the user can see.
export const GET = withApi(async () => {
  const actor = await requirePermission('branch_products', 'read');
  return Response.json(await listPriceGrid(actor));
});
