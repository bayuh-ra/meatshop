import { idSchema } from '../../../../../../schema/access';
import { moveCategorySchema } from '../../../../../../schema/category';
import { moveCategory } from '../../../../../../services/categories';
import { requirePermission } from '../../../../../../lib/rbac/can';
import { withApi } from '../../../../../../lib/http';

type Ctx = { params: Promise<{ id: string }> };

// Up/down arrows: swaps the sort number with the neighbour in the same group.
export const POST = withApi(async (req, { params }: Ctx) => {
  const actor = await requirePermission('categories', 'update');
  const id = idSchema.parse((await params).id);
  const { direction } = moveCategorySchema.parse(await req.json().catch(() => ({})));
  return Response.json(await moveCategory(actor, id, direction));
});
