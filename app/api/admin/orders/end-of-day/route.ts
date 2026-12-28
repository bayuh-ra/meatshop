import { requirePermission } from '../../../../../lib/rbac/can';
import { withApi } from '../../../../../lib/http';
import { daySummarySchema } from '../../../../../schema/end-of-day';
import { getDaySummary } from '../../../../../services/end-of-day';

/** ?date=YYYY-MM-DD (Manila, default today) and ?branchId=. Branch staff only ever see their own branch. */
export const GET = withApi(async (req) => {
  const actor = await requirePermission('reports', 'read');
  const filter = daySummarySchema.parse(Object.fromEntries(new URL(req.url).searchParams));
  return Response.json(await getDaySummary(actor, filter));
});
