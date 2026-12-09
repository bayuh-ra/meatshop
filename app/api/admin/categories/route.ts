import { categorySchema } from '../../../../schema/category';
import { createCategory, listCategories } from '../../../../services/categories';
import { requirePermission } from '../../../../lib/rbac/can';
import { withApi } from '../../../../lib/http';

export const GET = withApi(async () => {
  await requirePermission('categories', 'read');
  return Response.json({ categories: await listCategories() });
});

export const POST = withApi(async (req) => {
  const actor = await requirePermission('categories', 'create');
  const input = categorySchema.parse(await req.json().catch(() => ({})));
  return Response.json(await createCategory(actor, input), { status: 201 });
});
