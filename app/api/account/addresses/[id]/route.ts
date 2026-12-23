import { requireCustomer } from '../../../../../lib/auth/session';
import { withApi } from '../../../../../lib/http';
import { idSchema } from '../../../../../schema/access';
import { customerAddressSchema, setDefaultAddressSchema } from '../../../../../schema/customer-address';
import { deleteAddress, setDefaultAddress, updateAddress } from '../../../../../services/addresses';

type Ctx = { params: Promise<{ id: string }> };

// One of the logged-in customer's own addresses. Another customer's address answers 404.
export const PATCH = withApi(async (req, { params }: Ctx) => {
  const actor = await requireCustomer();
  const id = idSchema.parse((await params).id);
  const body = await req.json().catch(() => ({}));
  if (setDefaultAddressSchema.safeParse(body).success) return Response.json(await setDefaultAddress(actor, id));
  return Response.json(await updateAddress(actor, id, customerAddressSchema.parse(body)));
});

export const DELETE = withApi(async (_req, { params }: Ctx) => {
  const actor = await requireCustomer();
  return Response.json(await deleteAddress(actor, idSchema.parse((await params).id)));
});
