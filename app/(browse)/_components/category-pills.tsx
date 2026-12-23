import Link from 'next/link';
import { cn } from '@/lib/utils';
import type { ShopCategory } from '@/services/shop';

/** "All" plus one pill per top category; `current` is the slug being viewed (none = All). */
export function CategoryPills({ categories, current }: { categories: ShopCategory[]; current?: string }) {
  const pills = [{ href: '/', label: 'All', on: !current }, ...categories.map((c) => ({ href: `/category/${c.slug}`, label: c.name, on: c.slug === current }))];
  return (
    <nav aria-label="Filter by category" className="-mx-4 flex gap-2 overflow-x-auto px-4 py-0.5 md:mx-0 md:px-0.5">
      {pills.map((p) => (
        <Link
          key={p.href}
          href={p.href}
          aria-current={p.on ? 'page' : undefined}
          className={cn('flex min-h-10 shrink-0 items-center rounded-full px-4 text-sm font-semibold ring-1', p.on ? 'bg-primary text-white ring-primary' : 'bg-card text-brand-ink ring-border')}
        >
          {p.label}
        </Link>
      ))}
    </nav>
  );
}
