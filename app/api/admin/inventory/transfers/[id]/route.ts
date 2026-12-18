import { idSchema } from '../../../../../../schema/access';
import { transferActionSchema } from '../../../../../../schema/inventory';
import { actOnTransfer } from '../../../../../../services/inventory/transfers';
import { requirePermission } from '../../../../../../lib/rbac/can';
import { withApi } from '../../../../../../lib/http';

type Ctx = { params: Promise<{ id: string }> };

// { action: 'dispatch' | 'decline' } by the sending branch, { action: 'receive' } by the receiving branch,
// { action: 'cancel' } by the receiving branch for a request to a location.
export const POST = withApi(async (req, { params }: Ctx) => {
  const actor = await requirePermission('inventory', 'update');
  const id = idSchema.parse((await params).id);
  const { action } = transferActionSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await actOnTransfer(actor, id, action));
});
