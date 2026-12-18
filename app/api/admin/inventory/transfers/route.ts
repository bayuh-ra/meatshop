import { branchQuerySchema, transferSchema } from '../../../../../schema/inventory';
import { createTransfer, listTransfers } from '../../../../../services/inventory/transfers';
import { requirePermission } from '../../../../../lib/rbac/can';
import { withApi } from '../../../../../lib/http';

// Transfers in and out of one branch (newest first) with the branches the dialog can pick.
export const GET = withApi(async (req) => {
  const actor = await requirePermission('inventory', 'read');
  const { branchId } = branchQuerySchema.parse({ branchId: new URL(req.url).searchParams.get('branchId') ?? '' });
  return Response.json(await listTransfers(actor, branchId));
});

// Send (dispatched at once, stock leaves the sending branch) or request (waits for the sending branch).
export const POST = withApi(async (req) => {
  const actor = await requirePermission('inventory', 'create');
  const input = transferSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await createTransfer(actor, input), { status: 201 });
});
