import { idSchema } from '../../../../../../../schema/access';
import { receiveFromLocationSchema } from '../../../../../../../schema/inventory';
import { receiveFromLocation } from '../../../../../../../services/inventory/location-requests';
import { requirePermission } from '../../../../../../../lib/rbac/can';
import { withApi } from '../../../../../../../lib/http';

type Ctx = { params: Promise<{ id: string }> };

// A request from a location: the requesting branch records what arrived ({ lines: [{ lineId, quantity, expiryDate, batchCode }] }).
export const POST = withApi(async (req, { params }: Ctx) => {
  const actor = await requirePermission('inventory', 'update');
  const id = idSchema.parse((await params).id);
  const body = receiveFromLocationSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await receiveFromLocation(actor, id, body));
});
