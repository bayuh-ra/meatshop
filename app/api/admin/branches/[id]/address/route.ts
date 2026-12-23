import { idSchema } from '../../../../../../schema/access';
import { addressSchema } from '../../../../../../schema/address';
import { getBranchAddress, saveBranchAddress } from '../../../../../../services/branch-address';
import { requirePermission } from '../../../../../../lib/rbac/can';
import { withApi } from '../../../../../../lib/http';

type Ctx = { params: Promise<{ id: string }> };

export const GET = withApi(async (_req, { params }: Ctx) => {
  await requirePermission('branches', 'read');
  return Response.json({ address: await getBranchAddress(idSchema.parse((await params).id)) });
});

export const PUT = withApi(async (req, { params }: Ctx) => {
  const actor = await requirePermission('branches', 'update');
  const id = idSchema.parse((await params).id);
  const input = addressSchema.parse(await req.json().catch(() => ({})));
  return Response.json(await saveBranchAddress(actor, id, input));
});
