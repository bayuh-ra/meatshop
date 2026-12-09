import { idSchema } from '../../../../../schema/access';
import { updateSupplierSchema } from '../../../../../schema/supplier';
import { updateSupplier } from '../../../../../services/suppliers';
import { requirePermission } from '../../../../../lib/rbac/can';
import { withApi } from '../../../../../lib/http';

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = withApi(async (req, { params }: Ctx) => {
  const actor = await requirePermission('suppliers', 'update');
  const id = idSchema.parse((await params).id);
  const input = updateSupplierSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await updateSupplier(actor, id, input));
});
