import { requirePermission } from '../../../../../../lib/rbac/can';
import { withApi } from '../../../../../../lib/http';
import { idSchema } from '../../../../../../schema/access';
import { refundSchema } from '../../../../../../schema/refund';
import { createRefund, listOrderRefunds } from '../../../../../../services/refunds';

type Ctx = { params: Promise<{ id: string }> };

export const GET = withApi(async (_req, { params }: Ctx) => {
  const actor = await requirePermission('orders', 'read');
  const id = idSchema.parse((await params).id);
  return Response.json({ refunds: await listOrderRefunds(actor, id) });
});

// Staff record money handed back. The service caps it and restocks under the order's lock.
export const POST = withApi(async (req, { params }: Ctx) => {
  const actor = await requirePermission('orders', 'update');
  const id = idSchema.parse((await params).id);
  const input = refundSchema.parse(await req.json().catch(() => ({})));
  return Response.json({ refund: await createRefund(actor, id, input) }, { status: 201 });
});
