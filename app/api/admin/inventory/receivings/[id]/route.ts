import { idSchema } from '../../../../../../schema/access';
import { getReceiving } from '../../../../../../services/inventory/receiving';
import { requirePermission } from '../../../../../../lib/rbac/can';
import { withApi } from '../../../../../../lib/http';

type Ctx = { params: Promise<{ id: string }> };

// One receiving with its product lines.
export const GET = withApi(async (_req, { params }: Ctx) => {
  const actor = await requirePermission('inventory', 'read');
  const id = idSchema.parse((await params).id);
  return Response.json(await getReceiving(actor, id));
});
