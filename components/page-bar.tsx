'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { PAGE_SIZES, type Pages } from '@/hooks/use-pages';
import { pageNumbers } from '@/lib/page-numbers';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

type Props = {
  pages: Pages;
  /** Plural word for the items, e.g. "products". */
  noun: string;
  /** Extra text after the count, e.g. " · 49 deliveries". */
  extra?: string;
};

/** "Showing 1–10 of 124 deliveries", rows per page and numbered pages. Hidden at 10 items or fewer. */
export function PageBar({ pages: p, noun, extra = '' }: Props) {
  if (p.total <= PAGE_SIZES[0]) return null;
  const current = p.page + 1;
  const isFirst = p.page === 0;
  const isLast = current === p.pages;

  return (
    <nav
      aria-label="Pages"
      className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 border-t border-border px-4 py-3 text-sm sm:px-5"
    >
      <p role="status" className="text-muted-foreground">
        Showing {p.from}–{p.to} of {p.total} {noun}
        {extra}
      </p>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 max-sm:w-full max-sm:justify-between">
        <div className="flex items-center gap-2.5">
          <span className="text-muted-foreground">Rows per page</span>
          <div role="group" aria-label="Rows per page" className="flex gap-0.5 rounded-xl bg-muted p-1">
            {PAGE_SIZES.map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={p.size === n}
                onClick={() => p.setSize(n)}
                className={cn(
                  'h-10 min-w-11 rounded-lg px-2.5',
                  p.size === n ? 'bg-card font-bold shadow-sm' : 'font-medium text-muted-foreground hover:text-foreground',
                )}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-1.5 max-sm:w-full max-sm:justify-between">
          <Button
            variant="outline"
            size="icon"
            className="size-12"
            aria-label="Previous page"
            disabled={isFirst}
            onClick={() => p.goTo(p.page - 1)}
          >
            <ChevronLeft />
          </Button>
          <span className="font-semibold sm:hidden">
            Page {current} of {p.pages}
          </span>
          <span className="flex items-center gap-1.5 max-sm:hidden">
            {pageNumbers(current, p.pages).map((n, i) =>
              n === 0 ? (
                <span key={`gap-${i}`} aria-hidden className="w-10 text-center text-muted-foreground">
                  …
                </span>
              ) : (
                <button
                  key={n}
                  type="button"
                  aria-label={`Page ${n}`}
                  aria-current={n === current ? 'page' : undefined}
                  onClick={() => p.goTo(n - 1)}
                  className={cn('size-12 rounded-lg text-base font-semibold', n === current ? 'bg-brand-ink text-white' : 'hover:bg-muted')}
                >
                  {n}
                </button>
              ),
            )}
          </span>
          <Button
            variant="outline"
            size="icon"
            className="size-12"
            aria-label="Next page"
            disabled={isLast}
            onClick={() => p.goTo(p.page + 1)}
          >
            <ChevronRight />
          </Button>
        </div>
      </div>
    </nav>
  );
}
