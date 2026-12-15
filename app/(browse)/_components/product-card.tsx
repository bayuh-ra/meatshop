import Link from 'next/link';
import { peso } from '@/lib/logic';
import { cn } from '@/lib/utils';
import { UNIT_LABEL } from '@/schema/shop';
import type { ShopProductCard } from '@/services/shop';

export function ProductCard({ product }: { product: ShopProductCard }) {
  return (
    <Link
      href={`/products/${product.id}`}
      className="flex min-w-0 flex-col overflow-hidden rounded-xl bg-card shadow-sm ring-1 ring-black/5 transition-shadow hover:shadow-md active:scale-[0.98]"
    >
      <span
        className={cn('relative flex aspect-4/3 items-center justify-center text-3xl font-bold text-white', product.imageUrl ? 'bg-muted' : 'bg-primary')}
      >
        {product.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={product.imageUrl} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
        ) : (
          product.name.trim().charAt(0).toUpperCase()
        )}
      </span>
      <span className="flex flex-1 flex-col gap-0.5 px-3 pb-3 pt-2.5 md:px-4 md:pb-4 md:pt-3">
        <span className="line-clamp-2 break-words text-[15px] font-medium text-brand-ink md:text-base">{product.name}</span>
        <span className="mt-auto text-lg font-bold text-primary md:text-xl">
          {peso(product.priceCents / 100)} <span className="text-sm font-medium text-brand-ink/70">/ {UNIT_LABEL[product.unit]}</span>
        </span>
      </span>
    </Link>
  );
}

export function ProductGrid({ products }: { products: ShopProductCard[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 md:gap-3.5 xl:gap-5">
      {products.map((p) => (
        <ProductCard key={p.id} product={p} />
      ))}
    </div>
  );
}
