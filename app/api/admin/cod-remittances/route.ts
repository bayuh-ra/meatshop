// COD remittance and payout statements, both under the riders module. Seeing who holds cash needs
// riders:read; payout figures and receiving cash need riders:update (the permission that manages riders).
import { idSchema } from '../../../../schema/access';
import { codRemittanceSchema, payoutWeekSchema } from '../../../../schema/cod';
import { createCodRemittance, getCodOverview, getPayoutStatement, listRiderCod, payoutWeek } from '../../../../services/cod';
import { requirePermission } from '../../../../lib/rbac/can';
import { withApi } from '../../../../lib/http';

/** ?riderId= that rider's unsettled orders; ?week=this|last payout statements; otherwise the COD overview. */
export const GET = withApi(async (req) => {
  const actor = await requirePermission('riders', 'read');
  const query = new URL(req.url).searchParams;
  const riderId = query.get('riderId');
  const week = query.get('week');
  if (riderId) return Response.json({ orders: await listRiderCod(actor, idSchema.parse(riderId)) });
  if (week) {
    await requirePermission('riders', 'update');
    return Response.json({ statement: await getPayoutStatement(actor, payoutWeek(payoutWeekSchema.parse(week))) });
  }
  return Response.json(await getCodOverview(actor));
});

export const POST = withApi(async (req) => {
  const actor = await requirePermission('riders', 'update');
  const input = codRemittanceSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await createCodRemittance(actor, input), { status: 201 });
});
