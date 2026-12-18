'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { isActive, SHOP_LINKS } from './nav-links';

/** Phone bottom bar (below 768 px). The same links sit in the header on wider screens. */
export function BottomNav() {
  const pathname = usePathname() ?? '/';
  return (
    <nav
      aria-label="Shop"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="grid grid-cols-5">
        {SHOP_LINKS.map(({ href, label, icon: Icon }) => {
          const on = isActive(pathname, href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={on ? 'page' : undefined}
                className={cn(
                  'flex flex-col items-center justify-center gap-0.5 min-h-15 text-xs',
                  on ? 'font-bold text-primary' : 'font-medium text-muted-foreground',
                )}
              >
                <Icon className="h-6 w-6" aria-hidden />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Text links plus a red Cart button, from 768 px up. */
export function HeaderNav() {
  const pathname = usePathname() ?? '/';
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
                className={cn(
                  'flex items-center text-[15px]',
                  isCart
                    ? 'h-12 gap-2.5 rounded-xl bg-primary px-4.5 font-semibold text-primary-foreground hover:bg-primary-hover'
                    : 'min-h-11 px-2.5 hover:text-primary-hover',
                  !isCart && (on ? 'font-bold text-primary' : 'font-medium text-brand-ink'),
                )}
              >
                {isCart && <Icon className="h-5 w-5" aria-hidden />}
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
