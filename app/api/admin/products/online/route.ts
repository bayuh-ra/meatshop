import { onlineManySchema } from '../../../../../schema/product';
import { setOnlineMany } from '../../../../../services/products';
import { requirePermission } from '../../../../../lib/rbac/can';
import { withApi } from '../../../../../lib/http';

// Show or hide many products at one branch. Own-branch staff are limited to their branch in the service.
export const PATCH = withApi(async (req) => {
  const actor = await requirePermission('branch_products', 'update');
  const { ids, branchId, online } = onlineManySchema.parse(await req.json().catch(() => ({})));
  return Response.json(await setOnlineMany(actor, branchId, ids, online));
});
