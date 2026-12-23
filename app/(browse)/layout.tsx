import Link from 'next/link';
import { ShopNotReady } from '@/components/shopper/shop-not-ready';
import { shopViewport } from '@/constants/shop';
import { currentBranch, offeredBranches } from './_lib/branch';
import { requireAcceptanceGate } from './_lib/require-acceptance';
import { BrowseHeader } from './_components/browse-header';
import { BottomNav } from './_components/bottom-nav';

// Real customer browsing (home, categories, products, search), cart, checkout and orders, for one branch at a time.
// Account stays in app/(shop) on the demo shell until its phase.
export const viewport = shopViewport;

export default async function BrowseLayout({ children }: { children: React.ReactNode }) {
  await requireAcceptanceGate();
  const [branch, branches] = await Promise.all([currentBranch(), offeredBranches()]);
  if (!branch) return <ShopNotReady />;
  return (
    <div className="flex min-h-screen flex-col bg-background pb-[calc(3.75rem+env(safe-area-inset-bottom))] md:pb-0">
      <BrowseHeader branch={branch} branches={branches} />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-6 pt-4 md:px-6 md:pb-14 md:pt-6">{children}</main>
      <footer className="no-print bg-brand-ink text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-6 text-sm md:px-6">
          <span>Jovanne’s Meat Shop. Premium quality meats, Digos City.</span>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <Link href="/pages/terms" className="flex min-h-8 items-center underline">Terms</Link>
            <Link href="/pages/privacy" className="flex min-h-8 items-center underline">Privacy</Link>
            <Link href="/credits" className="flex min-h-8 items-center underline">Photo credits</Link>
          </div>
        </div>
      </footer>
      <BottomNav />
    </div>
  );
}
