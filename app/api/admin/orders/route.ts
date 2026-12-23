import { requirePermission } from '../../../../lib/rbac/can';
import { withApi } from '../../../../lib/http';
import { listOrders } from '../../../../services/orders';
import type { OrderStatus } from '../../../../prisma/generated/enums';

// Staff order list. Optional ?status= and ?branchId= filters.
export const GET = withApi(async (req) => {
  const actor = await requirePermission('orders', 'read');
  const url = new URL(req.url);
  const status = url.searchParams.get('status');
  const branchId = url.searchParams.get('branchId');
  return Response.json({ orders: await listOrders(actor, { status: (status as OrderStatus) ?? undefined, branchId: branchId ?? undefined }) });
});
