// COD remittance and payout statements. Both belong to the riders module: reading needs riders:read,
// receiving a rider's cash needs riders:update (the same permission that manages the rider).
import { idSchema } from '../../../../schema/access';
import { codRemittanceSchema, payoutWeekSchema } from '../../../../schema/cod';
import { createCodRemittance, getCodOverview, getPayoutStatement, listRiderCod, payoutWeek } from '../../../../services/cod';
import { requirePermission } from '../../../../lib/rbac/can';
import { withApi } from '../../../../lib/http';

/** ?riderId= that rider's unsettled orders; ?week=this|last payout statements; otherwise who holds cash. */
export const GET = withApi(async (req) => {
  const actor = await requirePermission('riders', 'read');
  const query = new URL(req.url).searchParams;
  const riderId = query.get('riderId');
  const week = query.get('week');
  if (riderId) return Response.json({ orders: await listRiderCod(actor, idSchema.parse(riderId)) });
  if (week) return Response.json({ statement: await getPayoutStatement(actor, payoutWeek(payoutWeekSchema.parse(week))) });
  return Response.json(await getCodOverview(actor));
});

export const POST = withApi(async (req) => {
  const actor = await requirePermission('riders', 'update');
  const input = codRemittanceSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await createCodRemittance(actor, input), { status: 201 });
});
