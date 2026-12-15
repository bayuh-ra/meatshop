import { historyQuerySchema } from '../../../../../schema/pricing';
import { listPriceHistory } from '../../../../../services/pricing';
import { manilaToday } from '../../../../../lib/manila-date';
import { requirePermission } from '../../../../../lib/rbac/can';
import { withApi } from '../../../../../lib/http';

// Changed prices in a Manila date range (default: today), newest first.
export const GET = withApi(async (req) => {
  const actor = await requirePermission('branch_products', 'read');
  const sp = new URL(req.url).searchParams;
  const today = manilaToday();
  const q = historyQuerySchema.parse({ from: sp.get('from') ?? today, to: sp.get('to') ?? today, branchId: sp.get('branchId') || undefined });
  return Response.json({ changes: await listPriceHistory(actor, q) });
});
