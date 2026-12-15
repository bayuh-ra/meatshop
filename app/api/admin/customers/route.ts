import { listCustomers } from '../../../../services/customers';
import { requirePermission } from '../../../../lib/rbac/can';
import { requireAllBranches } from '../../../../lib/rbac/branch';
import { withApi } from '../../../../lib/http';

export const GET = withApi(async () => {
  const actor = await requirePermission('users', 'read');
  requireAllBranches(actor);
  return Response.json({ customers: await listCustomers() });
});
