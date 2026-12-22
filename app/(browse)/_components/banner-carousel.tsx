'use client';

import Link from 'next/link';
import { cn } from '@/lib/utils';
import type { ShopBanner } from '@/services/shop';

/** Horizontal, swipeable strip of promo banners at the top of the customer home. */
export function BannerCarousel({ banners }: { banners: ShopBanner[] }) {
  if (!banners.length) return null;
  return (
    <section aria-label="Promotions" className="-mx-4 px-4 md:mx-0 md:px-0">
      <div className="flex gap-3 overflow-x-auto snap-x snap-mandatory pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {banners.map((b) => {
          const card = (
            <div className={cn('relative h-32 w-full overflow-hidden rounded-2xl bg-gradient-to-r p-5 text-white shadow-sm md:h-40', b.color)}>
              <div className="relative z-10 max-w-[75%]">
                <p className="text-lg font-bold leading-tight md:text-2xl">{b.title}</p>
                {b.subtitle && <p className="mt-1 text-sm opacity-90 md:text-base">{b.subtitle}</p>}
                {b.href && <span className="mt-3 inline-block rounded-full bg-white/25 px-3 py-1 text-xs font-semibold">Shop now</span>}
              </div>
              {b.emoji && <span className="absolute right-4 top-1/2 -translate-y-1/2 text-6xl md:text-7xl">{b.emoji}</span>}
            </div>
          );
          return (
            <div key={b.id} className="min-w-[85%] snap-start md:min-w-[48%] xl:min-w-[32%]">
              {b.href ? <Link href={b.href} className="block">{card}</Link> : card}
            </div>
          );
        })}
      </div>
    </section>
  );
}
