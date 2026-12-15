import { idSchema } from '../../../../../schema/access';
import { customerStatusSchema } from '../../../../../schema/customer';
import { setCustomerStatus } from '../../../../../services/customers';
import { requirePermission } from '../../../../../lib/rbac/can';
import { requireAllBranches } from '../../../../../lib/rbac/branch';
import { withApi } from '../../../../../lib/http';

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = withApi(async (req, { params }: Ctx) => {
  const actor = await requirePermission('users', 'update');
  requireAllBranches(actor);
  const id = idSchema.parse((await params).id);
  const { status } = customerStatusSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await setCustomerStatus(actor, id, status));
});
