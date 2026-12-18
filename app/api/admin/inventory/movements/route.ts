import { movementsQuerySchema } from '../../../../../schema/inventory';
import { listMovements } from '../../../../../services/inventory/movements';
import { requirePermission } from '../../../../../lib/rbac/can';
import { withApi } from '../../../../../lib/http';

// The stock ledger of one branch, newest first (at most 500 rows). Filters: type, Manila dates, product, hide sales.
export const GET = withApi(async (req) => {
  const actor = await requirePermission('inventory', 'read');
  const sp = new URL(req.url).searchParams;
  const opt = (k: string) => sp.get(k) || undefined;
  const q = movementsQuerySchema.parse({
    branchId: sp.get('branchId') ?? '',
    type: opt('type'),
    from: opt('from'),
    to: opt('to'),
    q: opt('q'),
    hideSales: opt('hideSales'),
  });
  return Response.json({ movements: await listMovements(actor, q) });
});
