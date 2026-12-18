import { idSchema } from '../../../../../../../schema/access';
import { rejectReceivingSchema } from '../../../../../../../schema/inventory';
import { rejectReceiving } from '../../../../../../../services/inventory/receiving';
import { requirePermission } from '../../../../../../../lib/rbac/can';
import { withApi } from '../../../../../../../lib/http';

type Ctx = { params: Promise<{ id: string }> };

// Reject a waiting delivery with a reason: no stock is added.
export const POST = withApi(async (req, { params }: Ctx) => {
  const actor = await requirePermission('inventory', 'approve');
  const id = idSchema.parse((await params).id);
  const input = rejectReceivingSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await rejectReceiving(actor, id, input));
});
