import { riderSchema } from '../../../../schema/rider';
import { createRider, listRiders } from '../../../../services/riders';
import { requirePermission } from '../../../../lib/rbac/can';
import { branchWhere } from '../../../../lib/rbac/branch';
import { withApi } from '../../../../lib/http';

export const GET = withApi(async () => {
  const actor = await requirePermission('riders', 'read');
  return Response.json({ riders: await listRiders(branchWhere(actor).branchId) });
});

export const POST = withApi(async (req) => {
  const actor = await requirePermission('riders', 'create');
  const input = riderSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await createRider(actor, input), { status: 201 });
});
