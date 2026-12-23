'use client';

import Link from 'next/link';
import { ShoppingCart } from 'lucide-react';
import { addToCart, lineKey, updateCartLine } from '@/contexts/cart';
import { useCartLines } from '@/hooks/use-cart';
import { cardControl } from '@/lib/cart-card';
import { QtyStepper } from './qty-stepper';

type Props = { product: { id: string; name: string; soldByWeight: boolean; weightChoicesG: number[] }; unit: string };

const OUTLINE = 'flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-border bg-card text-sm font-semibold text-brand-ink hover:border-primary hover:text-primary';

export function CardCartControl({ product, unit }: Props) {
  const control = cardControl(product, useCartLines());
  if (control.kind === 'unavailable') {
    return <p className="flex min-h-11 items-center justify-center text-center text-xs text-muted-foreground">Not available to order online yet</p>;
  }
  if (control.kind === 'stepper') {
    return <QtyStepper qty={control.line.qty} unit={unit} name={product.name} onChange={(qty) => updateCartLine(lineKey(control.line), { qty })} />;
  }
  if (control.kind === 'options') {
    return (
      <Link href={`/products/${product.id}`} className={OUTLINE}>
        {control.inCart > 0 ? `${control.inCart} in cart · Change` : 'Choose size'}
      </Link>
    );
  }
  return (
    <button type="button" className={OUTLINE} onClick={() => addToCart(control.line)}>
      <ShoppingCart className="h-4 w-4" aria-hidden />
      Add to cart<span className="sr-only">: {product.name}</span>
    </button>
  );
}
