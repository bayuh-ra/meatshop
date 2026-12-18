import { idSchema } from '../../../../../../../schema/access';
import { onlineSchema } from '../../../../../../../schema/product';
import { setOnline } from '../../../../../../../services/products';
import { requirePermission } from '../../../../../../../lib/rbac/can';
import { withApi } from '../../../../../../../lib/http';

type Ctx = { params: Promise<{ id: string; branchId: string }> };

// Online switch for one branch. Own-branch staff are limited to their branch in the service.
export const PATCH = withApi(async (req, { params }: Ctx) => {
  const actor = await requirePermission('branch_products', 'update');
  const p = await params;
  const id = idSchema.parse(p.id);
  const branchId = idSchema.parse(p.branchId);
  const { online } = onlineSchema.parse(await req.json().catch(() => ({})));
  await setOnline(actor, id, branchId, online);
  return Response.json({ ok: true });
});
