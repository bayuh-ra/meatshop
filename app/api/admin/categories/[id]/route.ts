import { idSchema } from '../../../../../schema/access';
import { updateCategorySchema } from '../../../../../schema/category';
import { deleteCategory, updateCategory } from '../../../../../services/categories';
import { requirePermission } from '../../../../../lib/rbac/can';
import { withApi } from '../../../../../lib/http';

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = withApi(async (req, { params }: Ctx) => {
  const actor = await requirePermission('categories', 'update');
  const id = idSchema.parse((await params).id);
  const input = updateCategorySchema.parse(await req.json().catch(() => ({})));
  return Response.json(await updateCategory(actor, id, input));
});

export const DELETE = withApi(async (_req, { params }: Ctx) => {
  await requirePermission('categories', 'delete');
  const id = idSchema.parse((await params).id);
  return Response.json(await deleteCategory(id));
});
