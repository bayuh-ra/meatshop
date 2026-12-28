import { cookies } from 'next/headers';
import { ShopShell } from '@/components/shopper/shop-shell';
import { shopViewport } from '@/constants/shop';
import { SHOP_BRANCH_COOKIE } from '@/schema/shop';
import { resolveShopBranch } from '@/services/shop';
import { requireAcceptanceGate } from '@/app/(browse)/_lib/require-acceptance';

// Jovanne's Meat Shop customer website: account pages (still on demo data).
// Browsing, cart, checkout and orders are real and live in app/(browse).
export const viewport = shopViewport;

export default async function ShopLayout({ children }: { children: React.ReactNode }) {
  await requireAcceptanceGate();
  const branch = await resolveShopBranch((await cookies()).get(SHOP_BRANCH_COOKIE)?.value);
  return <ShopShell branchId={branch?.id}>{children}</ShopShell>;
}
