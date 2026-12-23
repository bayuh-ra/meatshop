'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCartLines, useCartSummary } from '@/hooks/use-cart';
import { cartCount } from '@/contexts/cart';
import { peso } from '@/lib/logic';
import { cn } from '@/lib/utils';
import { isActive, SHOP_LINKS } from './nav-links';

const items = (n: number) => `${n} item${n === 1 ? '' : 's'}`;

/** Phone bottom bar (below 768 px). The same links sit in the header on wider screens. */
export function BottomNav() {
  const pathname = usePathname() ?? '/';
  const count = cartCount(useCartLines());
  return (
    <nav
      aria-label="Shop"
      className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="grid grid-cols-5">
        {SHOP_LINKS.map(({ href, label, icon: Icon }) => {
          const on = isActive(pathname, href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={on ? 'page' : undefined}
                aria-label={href === '/cart' && count ? `${label}, ${items(count)}` : undefined}
                className={cn(
                  'relative flex flex-col items-center justify-center gap-0.5 min-h-15 text-xs',
                  on ? 'font-bold text-primary' : 'font-medium text-muted-foreground',
                )}
              >
                <Icon className="h-6 w-6" aria-hidden />
                {label}
                {href === '/cart' && count > 0 && (
                  <span className="absolute left-1/2 top-1.5 ml-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-bold text-white ring-2 ring-card" aria-hidden>
                    {count > 99 ? '99+' : count}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Text links plus a red Cart button (total and item count once something is in it), from 768 px up. */
export function HeaderNav({ branchId }: { branchId: string }) {
  const pathname = usePathname() ?? '/';
  const { count, totalCents } = useCartSummary(branchId);
  const total = totalCents === undefined ? null : peso(totalCents / 100);
  return (
    <nav aria-label="Shop menu">
      <ul className="flex items-center gap-1">
        {SHOP_LINKS.map(({ href, label, icon: Icon }) => {
          const on = isActive(pathname, href);
          const isCart = href === '/cart';
          return (
            <li key={href} className={isCart ? 'order-last ml-2' : undefined}>
              <Link
                href={href}
                aria-current={on ? 'page' : undefined}
                aria-label={isCart && count ? [label, items(count), total].filter(Boolean).join(', ') : undefined}
                className={cn(
                  'flex items-center text-[15px]',
                  isCart
                    ? 'h-12 gap-2.5 rounded-xl bg-primary px-4.5 font-semibold text-primary-foreground hover:bg-primary-hover'
                    : 'min-h-11 px-2.5 hover:text-primary-hover',
                  !isCart && (on ? 'font-bold text-primary' : 'font-medium text-brand-ink'),
                )}
              >
                {isCart && <Icon className="h-5 w-5" aria-hidden />}
                {isCart && count > 0 ? (
                  <>
                    {total ?? label}
                    <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-white px-1.5 text-xs font-bold text-primary">{count > 99 ? '99+' : count}</span>
                  </>
                ) : (
                  label
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
