import { cache } from 'react';
import { cookies } from 'next/headers';
import { SHOP_BRANCH_COOKIE } from '../../../schema/shop';
import { listOfferedBranches, pickShopBranch } from '../../../services/shop';

/** Offered branches, loaded once per request (layout, chip and page share it). */
export const offeredBranches = cache(() => listOfferedBranches());

/** The branch this shopper browses, read once per request. */
export const currentBranch = cache(async () => pickShopBranch(await offeredBranches(), (await cookies()).get(SHOP_BRANCH_COOKIE)?.value));
