import { idSchema } from '../../../../../schema/access';
import { updateDeliveryZoneSchema } from '../../../../../schema/delivery-zone';
import { updateDeliveryZone } from '../../../../../services/delivery-zones';
import { requirePermission } from '../../../../../lib/rbac/can';
import { withApi } from '../../../../../lib/http';

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = withApi(async (req, { params }: Ctx) => {
  const actor = await requirePermission('delivery_zones', 'update');
  const id = idSchema.parse((await params).id);
  const input = updateDeliveryZoneSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await updateDeliveryZone(actor, id, input));
});
