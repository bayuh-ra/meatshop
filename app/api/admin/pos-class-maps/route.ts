import { can, requirePermission } from '../../../../lib/rbac/can';
import { withApi } from '../../../../lib/http';
import { classMapsSchema } from '../../../../schema/product';
import { saveClassMaps } from '../../../../services/product-import';

// Save how iBS classes map onto categories (set in the import preview); can create new categories.
export const PUT = withApi(async (req) => {
  const actor = await requirePermission('products', 'update');
  const { maps } = classMapsSchema.parse(await req.json().catch(() => ({})));
  // New categories (from an iBS class) also need permission to create categories.
  const canCreateCategories = maps.some((m) => m.newCategoryName) ? await can(actor, 'categories', 'create') : false;
  const { created } = await saveClassMaps(actor, maps, { canCreateCategories });
  return Response.json({ ok: true, created });
});
