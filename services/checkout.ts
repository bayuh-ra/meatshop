// What a branch's checkout offers right now, read with the same rules placeOrder enforces.
import { checkoutChoices, type CheckoutChoice } from '../lib/checkout';
import { addressLine } from '../lib/address-line';
import { prisma } from '../lib/db';
import { effectiveSetting, effectiveSettingCents } from '../lib/settings/effective';
import { findCheckoutBranch } from '../prisma/helper/shop';
import { notFound } from './access/shared';
import { branchRefusal } from './order-guards';

export type CheckoutOptions = {
  branch: { id: string; name: string; address: string | null };
  choices: CheckoutChoice[];
  /** The two limits the quote does not check. */
  maxItems: number;
  codLimitCents: number;
};

export async function getCheckoutOptions(branchId: string): Promise<CheckoutOptions> {
  const branch = await findCheckoutBranch(branchId);
  if (!branch) throw notFound('Branch');
  const [noDelivery, noPickup, payCod, payPickup, maxItems, codLimitCents] = await Promise.all([
    branchRefusal(prisma, branchId, 'delivery'),
    branchRefusal(prisma, branchId, 'pickup'),
    effectiveSetting(prisma, 'pay_cod', branchId),
    effectiveSetting(prisma, 'pay_pay_at_pickup', branchId),
    effectiveSetting(prisma, 'maxItems', branchId),
    effectiveSettingCents(prisma, 'codLimit', branchId),
  ]);
  return {
    branch: { id: branchId, name: branch.name, address: branch.address ? addressLine(branch.address) : null },
    choices: checkoutChoices({ delivery: !noDelivery, pickup: !noPickup, payCod: !!payCod, payPickup: !!payPickup }),
    maxItems: Number(maxItems),
    codLimitCents,
  };
}
