import { deliveryZoneSchema } from '../../../../schema/delivery-zone';
import { createDeliveryZone, listDeliveryZones } from '../../../../services/delivery-zones';
import { requirePermission } from '../../../../lib/rbac/can';
import { branchWhere } from '../../../../lib/rbac/branch';
import { withApi } from '../../../../lib/http';

export const GET = withApi(async () => {
  const actor = await requirePermission('delivery_zones', 'read');
  return Response.json({ zones: await listDeliveryZones(branchWhere(actor).branchId) });
});

export const POST = withApi(async (req) => {
  const actor = await requirePermission('delivery_zones', 'create');
  const input = deliveryZoneSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await createDeliveryZone(actor, input), { status: 201 });
});
