import { cutSchema } from '../../../../schema/cut';
import { createCut, listCuts } from '../../../../services/cuts';
import { requirePermission } from '../../../../lib/rbac/can';
import { withApi } from '../../../../lib/http';

// Cuts are part of the product catalog, so they use the `products` permission.

export const GET = withApi(async () => {
  await requirePermission('products', 'read');
  return Response.json({ cuts: await listCuts() });
});

export const POST = withApi(async (req) => {
  const actor = await requirePermission('products', 'create');
  const input = cutSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await createCut(actor, input), { status: 201 });
});
