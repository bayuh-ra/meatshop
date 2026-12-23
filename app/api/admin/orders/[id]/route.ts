import { requirePermission } from '../../../../../lib/rbac/can';
import { withApi } from '../../../../../lib/http';
import { idSchema } from '../../../../../schema/access';
import { getOrder } from '../../../../../services/orders';

type Ctx = { params: Promise<{ id: string }> };

// One order's full detail for staff.
export const GET = withApi(async (_req, { params }: Ctx) => {
  const actor = await requirePermission('orders', 'read');
  const id = idSchema.parse((await params).id);
  return Response.json({ order: await getOrder(actor, id) });
});
