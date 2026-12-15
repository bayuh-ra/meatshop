import Link from 'next/link';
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
    <div className="flex min-h-screen flex-col bg-background pb-[calc(3.75rem+env(safe-area-inset-bottom))] md:pb-0">
      <BrowseHeader branch={branch} branches={branches} />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-6 pt-4 md:px-6 md:pb-14 md:pt-6">{children}</main>
      <footer className="bg-brand-ink text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-6 text-sm md:px-6">
          <span>Jovanne’s Meat Shop. Premium quality meats, Digos City.</span>
          <Link href="/credits" className="flex min-h-8 items-center underline">Photo credits</Link>
        </div>
      </footer>
      <BottomNav />
    </div>
  );
}
