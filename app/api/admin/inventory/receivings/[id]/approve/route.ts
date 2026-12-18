import { idSchema } from '../../../../../../../schema/access';
import { approveReceiving } from '../../../../../../../services/inventory/receiving';
import { requirePermission } from '../../../../../../../lib/rbac/can';
import { withApi } from '../../../../../../../lib/http';

type Ctx = { params: Promise<{ id: string }> };

// Approve a waiting delivery: its stock is added now.
export const POST = withApi(async (_req, { params }: Ctx) => {
  const actor = await requirePermission('inventory', 'approve');
  const id = idSchema.parse((await params).id);
  return Response.json(await approveReceiving(actor, id));
});
