import { createProductSchema } from '../../../../schema/product';
import { createProduct, listProducts } from '../../../../services/products';
import { requirePermission } from '../../../../lib/rbac/can';
import { withApi } from '../../../../lib/http';

// Product managers (products:read) and branch staff who switch products online (branch_products:read) both see the list.
export const GET = withApi(async () => {
  const actor = await requirePermission('products', 'read').catch(() => requirePermission('branch_products', 'read'));
  return Response.json({ products: await listProducts(actor) });
});

export const POST = withApi(async (req) => {
  const actor = await requirePermission('products', 'create');
  const input = createProductSchema.parse(await req.json().catch(() => ({})));
  if (input.branches.some((b) => b.online)) await requirePermission('branch_products', 'update');
  return Response.json(await createProduct(actor, input), { status: 201 });
});
