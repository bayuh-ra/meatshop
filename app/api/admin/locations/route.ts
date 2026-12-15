import { locationSchema } from '../../../../schema/branch';
import { createLocation } from '../../../../services/locations';
import { requirePermission } from '../../../../lib/rbac/can';
import { withApi } from '../../../../lib/http';

// Locations are listed with the branches (GET /api/admin/branches).
export const POST = withApi(async (req) => {
  const actor = await requirePermission('branches', 'create');
  const input = locationSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await createLocation(actor, input), { status: 201 });
});
