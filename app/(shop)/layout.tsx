import { cookies } from 'next/headers';
import { ShopShell } from '@/components/shopper/shop-shell';
import { shopViewport } from '@/constants/shop';
import { SHOP_BRANCH_COOKIE } from '@/schema/shop';
import { resolveShopBranch } from '@/services/shop';
import { requireAcceptanceGate } from '@/app/(browse)/_lib/require-acceptance';

// Jovanne's Meat Shop customer website: cart, checkout, orders and account (still on demo data).
// Browsing (home, categories, products, search) lives in app/(browse).
export const viewport = shopViewport;

export default async function ShopLayout({ children }: { children: React.ReactNode }) {
  await requireAcceptanceGate();
  const branch = await resolveShopBranch((await cookies()).get(SHOP_BRANCH_COOKIE)?.value);
  return <ShopShell open={!!branch}>{children}</ShopShell>;
}
