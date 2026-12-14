'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { isActive, SHOP_LINKS } from './nav-links';

/** Phone bottom bar (below 768 px). The same links sit in the header on wider screens. */
export function BottomNav() {
  const pathname = usePathname() ?? '/';
  return (
    <nav aria-label="Shop" className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] md:hidden">
      <ul className="grid grid-cols-5">
        {SHOP_LINKS.map(({ href, label, icon: Icon }) => {
          const on = isActive(pathname, href);
          return (
            <li key={href}>
              <Link href={href} aria-current={on ? 'page' : undefined}
                className={cn('flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium', on ? 'text-primary' : 'text-muted-foreground')}>
                <Icon className="h-5 w-5" aria-hidden />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function HeaderNav() {
  const pathname = usePathname() ?? '/';
  return (
    <nav aria-label="Shop menu" className="hidden md:block">
      <ul className="flex gap-5">
        {SHOP_LINKS.map(({ href, label }) => (
          <li key={href}>
            <Link href={href} aria-current={isActive(pathname, href) ? 'page' : undefined}
              className={cn('text-sm font-medium', isActive(pathname, href) ? 'text-white underline underline-offset-4' : 'text-white/80 hover:text-white')}>
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
