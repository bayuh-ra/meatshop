import { idSchema } from '../../../../../schema/access';
import { updateProductSchema } from '../../../../../schema/product';
import { deleteProduct, getProduct, updateProduct } from '../../../../../services/products';
import { can, requirePermission } from '../../../../../lib/rbac/can';
import { HttpError, withApi } from '../../../../../lib/http';

type Ctx = { params: Promise<{ id: string }> };

export const GET = withApi(async (_req, { params }: Ctx) => {
  const actor = await requirePermission('products', 'read').catch(() => requirePermission('branch_products', 'read'));
  const product = await getProduct(actor, idSchema.parse((await params).id), await can(actor, 'products', 'read'));
  if (!product) throw new HttpError(404, 'NOT_FOUND', 'This product was not found. Refresh the page.');
  return Response.json({ product });
});

// The item code and unit are refused by the schema. Branch prices and restock levels need their own module's permission.
export const PATCH = withApi(async (req, { params }: Ctx) => {
  const actor = await requirePermission('products', 'update');
  const id = idSchema.parse((await params).id);
  const input = updateProductSchema.parse(await req.json().catch(() => ({})));
  if (input.branches?.some((b) => b.price !== undefined)) await requirePermission('branch_products', 'update');
  if (input.branches?.some((b) => b.restockLevel !== undefined)) await requirePermission('inventory', 'update');
  return Response.json(await updateProduct(actor, id, input));
});

export const DELETE = withApi(async (_req, { params }: Ctx) => {
  const actor = await requirePermission('products', 'delete');
  return Response.json(await deleteProduct(actor, idSchema.parse((await params).id)));
});
