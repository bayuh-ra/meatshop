import Link from 'next/link';
import { Search } from 'lucide-react';
import { BrandLogo } from '@/components/brand';
import type { ShopBranch } from '@/services/shop';
import { BranchChip } from './branch-chip';
import { HeaderNav } from './bottom-nav';

/** Red header: logo, search, branch chip; on wider screens also the shop links. */
export function BrowseHeader({ branch, branches, q = '' }: { branch: ShopBranch; branches: ShopBranch[]; q?: string }) {
  return (
    <header className="sticky top-0 z-30 bg-primary pt-[env(safe-area-inset-top)] text-white shadow-sm">
      <div className="mx-auto flex max-w-5xl flex-col gap-2.5 px-4 py-3">
        <div className="flex items-center justify-between gap-4">
          <Link href="/" aria-label="Jovanne’s Meat Shop home" className="shrink-0 rounded-md bg-white px-1.5 py-1">
            <BrandLogo className="h-9 w-auto" priority />
          </Link>
          <HeaderNav />
        </div>
        <form action="/search" role="search" className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input type="search" name="q" defaultValue={q} maxLength={80} aria-label="Search products"
            placeholder="Search meat, grocery, or essentials…"
            className="h-10 w-full rounded-full bg-white pl-9 pr-4 text-sm text-brand-ink outline-none ring-2 ring-transparent focus:ring-white/60" />
        </form>
        <div><BranchChip current={branch} branches={branches} /></div>
      </div>
    </header>
  );
}
