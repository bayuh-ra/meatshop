import { requirePermission } from '../../../../../lib/rbac/can';
import { withApi } from '../../../../../lib/http';
import { staffOrderSchema } from '../../../../../schema/staff-order';
import { createStaffOrder } from '../../../../../services/orders';

// Staff take a walk-in or phone order for an existing customer. Totals are computed server-side.
export const POST = withApi(async (req) => {
  const actor = await requirePermission('orders', 'create');
  const input = staffOrderSchema.parse(await req.json().catch(() => ({})));
  return Response.json({ order: await createStaffOrder(actor, input) }, { status: 201 });
});
