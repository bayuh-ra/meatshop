import { idSchema } from '../../../../../schema/access';
import { updateProductSchema } from '../../../../../schema/product';
import { updateProduct } from '../../../../../services/products';
import { requirePermission } from '../../../../../lib/rbac/can';
import { withApi } from '../../../../../lib/http';

type Ctx = { params: Promise<{ id: string }> };

// Website-only fields. iBS fields are refused by the schema.
export const PATCH = withApi(async (req, { params }: Ctx) => {
  const actor = await requirePermission('products', 'update');
  const id = idSchema.parse((await params).id);
  const input = updateProductSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await updateProduct(actor, id, input));
});
