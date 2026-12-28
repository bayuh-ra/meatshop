// COD remittance and payout statements. All reads need riders:read. Cash figures also need reports:read or
// cod:remit, payout figures need riders:update (the permission that manages riders), and receiving cash needs cod:remit.
import { idSchema } from '../../../../schema/access';
import { codRemittanceSchema, payoutWeekSchema } from '../../../../schema/cod';
import { createCodRemittance, getCodOverview, getPayoutStatement, listRiderCod, payoutWeek } from '../../../../services/cod';
import { can, requirePermission } from '../../../../lib/rbac/can';
import { HttpError, withApi } from '../../../../lib/http';

/** ?riderId= that rider's unsettled orders; ?week=this|last payout statements; otherwise the COD overview. */
export const GET = withApi(async (req) => {
  const actor = await requirePermission('riders', 'read');
  const query = new URL(req.url).searchParams;
  const riderId = query.get('riderId');
  const week = query.get('week');
  if (week && !riderId) {
    await requirePermission('riders', 'update');
    return Response.json({ statement: await getPayoutStatement(actor, payoutWeek(payoutWeekSchema.parse(week))) });
  }
  if (!(await can(actor, 'reports', 'read')) && !(await can(actor, 'cod', 'remit'))) {
    throw new HttpError(403, 'FORBIDDEN', 'Not allowed');
  }
  if (riderId) return Response.json({ orders: await listRiderCod(actor, idSchema.parse(riderId)) });
  return Response.json(await getCodOverview(actor));
});

export const POST = withApi(async (req) => {
  const actor = await requirePermission('cod', 'remit');
  const input = codRemittanceSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await createCodRemittance(actor, input), { status: 201 });
});
