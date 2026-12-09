import { supplierSchema } from '../../../../schema/supplier';
import { createSupplier, listSuppliers } from '../../../../services/suppliers';
import { requirePermission } from '../../../../lib/rbac/can';
import { withApi } from '../../../../lib/http';

export const GET = withApi(async () => {
  await requirePermission('suppliers', 'read');
  return Response.json({ suppliers: await listSuppliers() });
});

export const POST = withApi(async (req) => {
  const actor = await requirePermission('suppliers', 'create');
  const input = supplierSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await createSupplier(actor, input), { status: 201 });
});
