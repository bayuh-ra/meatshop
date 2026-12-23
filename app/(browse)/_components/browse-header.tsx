import Link from 'next/link';
import { Search } from 'lucide-react';
import { BrandLogo } from '@/components/brand';
import type { ShopBranch } from '@/services/shop';
import { BranchChip } from './branch-chip';
import { HeaderNav } from './bottom-nav';

/** White header. Phone: logo + branch, then search. Tablet: logo + links, then branch + search. Wide screens: one row. */
export function BrowseHeader({ branch, branches, q = '' }: { branch: ShopBranch; branches: ShopBranch[]; q?: string }) {
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-card pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-2.5 px-4 py-3 md:px-6 xl:gap-x-5">
        <Link href="/" aria-label="Jovanne’s Meat Shop home" className="order-1 shrink-0">
          <BrandLogo className="h-12 w-auto md:h-15" priority />
        </Link>
        <div className="order-2 ml-auto min-w-0 md:order-5 md:ml-0 xl:order-2">
          <BranchChip current={branch} branches={branches} />
        </div>
        <div className="order-3 ml-auto hidden md:block xl:order-5 xl:ml-0">
          <HeaderNav branchId={branch.id} />
        </div>
        {/* starts the second row on tablets */}
        <div className="order-4 hidden basis-full md:block xl:hidden" aria-hidden />
        <form action="/search" role="search" className="relative order-6 w-full md:w-auto md:flex-1 xl:order-3">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            type="search"
            name="q"
            defaultValue={q}
            maxLength={80}
            aria-label="Search products"
            placeholder="Search meat, grocery, or essentials…"
            className="h-12 w-full rounded-xl bg-muted pl-12 pr-4 text-base text-brand-ink outline-none ring-2 ring-transparent focus:ring-ring md:text-[15px]"
          />
        </form>
      </div>
    </header>
  );
}
