import { ShopNotReady } from '@/components/shopper/shop-not-ready';
import { shopViewport } from '@/constants/shop';
import { currentBranch, offeredBranches } from './_lib/branch';
import { BrowseHeader } from './_components/browse-header';
import { BottomNav } from './_components/bottom-nav';

// Real customer browsing (home, categories, products, search) for one branch at a time.
// Cart, checkout, orders and account stay in app/(shop) on the demo shell until their phase.
export const viewport = shopViewport;

export default async function BrowseLayout({ children }: { children: React.ReactNode }) {
  const [branch, branches] = await Promise.all([currentBranch(), offeredBranches()]);
  if (!branch) return <ShopNotReady />;
  return (
    <div className="min-h-screen bg-background pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-8">
      <BrowseHeader branch={branch} branches={branches} />
      <main className="mx-auto max-w-5xl px-4 py-4">{children}</main>
      <BottomNav />
    </div>
  );
}
