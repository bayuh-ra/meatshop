import { branchQuerySchema, receiveSchema } from '../../../../../schema/inventory';
import { listReceivings, receiveStock } from '../../../../../services/inventory/receiving';
import { requirePermission } from '../../../../../lib/rbac/can';
import { withApi } from '../../../../../lib/http';

// Receivings of one branch: the newest 200, every waiting one, the active suppliers and the approval limit.
export const GET = withApi(async (req) => {
  const actor = await requirePermission('inventory', 'read');
  const { branchId } = branchQuerySchema.parse({ branchId: new URL(req.url).searchParams.get('branchId') ?? '' });
  return Response.json(await listReceivings(actor, branchId));
});

// Receive stock: posted at once up to the approval limit, otherwise saved to wait for approval.
export const POST = withApi(async (req) => {
  const actor = await requirePermission('inventory', 'create');
  const input = receiveSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await receiveStock(actor, input), { status: 201 });
});
