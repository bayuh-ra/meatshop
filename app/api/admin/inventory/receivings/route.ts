import { branchQuerySchema, receiveSchema } from '../../../../../schema/inventory';
import { listReceivings, receiveStock } from '../../../../../services/inventory/receiving';
import { requirePermission } from '../../../../../lib/rbac/can';
import { withApi } from '../../../../../lib/http';

// Receivings of one branch (newest first) with the active suppliers the dialog can pick.
export const GET = withApi(async (req) => {
  const actor = await requirePermission('inventory', 'read');
  const { branchId } = branchQuerySchema.parse({ branchId: new URL(req.url).searchParams.get('branchId') ?? '' });
  return Response.json(await listReceivings(actor, branchId));
});

// Receive stock: posts the receiving, one batch per line and one receiving movement per line.
export const POST = withApi(async (req) => {
  const actor = await requirePermission('inventory', 'create');
  const input = receiveSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await receiveStock(actor, input), { status: 201 });
});
