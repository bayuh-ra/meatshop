import Link from 'next/link';
import { canOrder, packCents } from '@/lib/cart-card';
import { peso } from '@/lib/logic';
import { cn } from '@/lib/utils';
import { UNIT_LABEL } from '@/schema/shop';
import type { ShopProductCard } from '@/services/shop';
import { CardCartControl } from './card-cart-control';
import { gramsText } from './format';

export function ProductCard({ product }: { product: ShopProductCard }) {
  // Weighed goods are sold as packs: show the price of the smallest listed pack.
  const grams = product.soldByWeight ? product.weightChoicesG[0] : undefined;
  const isPack = grams !== undefined;
  const unit = isPack ? 'pc' : UNIT_LABEL[product.unit];
  const label = isPack ? product.weightChoicesG.map(gramsText).join(', ') : product.size;
  const cents = isPack ? packCents(product.priceCents, true, grams) : product.priceCents;
  return (
    <div className="flex min-w-0 flex-col overflow-hidden rounded-xl bg-card shadow-sm ring-1 ring-black/5 transition-shadow hover:shadow-md">
      <Link href={`/products/${product.id}`} className="flex flex-1 flex-col">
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
        <span className="flex flex-1 flex-col gap-0.5 px-3 pb-2 pt-2.5 md:px-4 md:pt-3">
          {product.categoryName && <span className="truncate text-xs text-muted-foreground">{product.categoryName}</span>}
          <span className="line-clamp-2 break-words text-[15px] font-semibold text-brand-ink md:text-base">
            {product.name}
            {label && <span className="font-normal text-muted-foreground"> | {label}</span>}
          </span>
          {product.description && <span className="line-clamp-1 text-xs text-muted-foreground">{product.description}</span>}
          <span className="mt-auto pt-1 text-lg font-bold text-primary md:text-xl">
            {/* Weighed goods with no pack sizes can't be ordered; their price stays per kg. */}
            {peso(cents / 100)} <span className="text-sm font-medium text-brand-ink/70">/ {canOrder(product) ? unit : 'kg'}</span>
          </span>
        </span>
      </Link>
      <div className="px-3 pb-3 md:px-4 md:pb-4">
        <CardCartControl
          product={{ id: product.id, name: product.name, soldByWeight: product.soldByWeight, weightChoicesG: product.weightChoicesG }}
          unit={unit}
        />
      </div>
    </div>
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
