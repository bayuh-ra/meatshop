import { weightChoicesSchema } from '../../../../schema/weight-choices';
import { listWeightChoices, saveWeightChoices } from '../../../../services/weight-choices';
import { requirePermission } from '../../../../lib/rbac/can';
import { withApi } from '../../../../lib/http';

export const GET = withApi(async () => {
  await requirePermission('products', 'read');
  return Response.json({ choices: await listWeightChoices() });
});

export const PUT = withApi(async (req) => {
  const actor = await requirePermission('products', 'update');
  const { choices } = weightChoicesSchema.parse(await req.json().catch(() => ({})));
  return Response.json({ choices: await saveWeightChoices(actor, choices) });
});
