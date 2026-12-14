import { listProducts } from '../../../../services/products';
import { requirePermission } from '../../../../lib/rbac/can';
import { withApi } from '../../../../lib/http';

// Product managers (products:read) and branch staff who switch products online (branch_products:read) both see the list.
export const GET = withApi(async () => {
  const actor = await requirePermission('products', 'read').catch(() => requirePermission('branch_products', 'read'));
  return Response.json({ products: await listProducts(actor) });
});
