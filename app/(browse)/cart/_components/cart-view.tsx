'use client';

import Link from 'next/link';
import { ShoppingCart } from 'lucide-react';
import { ProductImage } from '@/components/product-image';
import { lineKey, removeFromCart, updateCartLine, type CartLine } from '@/contexts/cart';
import { quoteLines, useCartLines, useCartReady } from '@/hooks/use-cart';
import { useQuote } from '@/hooks/use-quote';
import { refusalMessage } from '@/lib/api-client';
import { packCents } from '@/lib/cart-card';
import { peso } from '@/lib/logic';
import { UNIT_LABEL } from '@/schema/shop';
import type { QuoteLine, QuoteLineProblem } from '@/services/quote';
import { gramsText } from '../../_components/format';
import { QtyStepper } from '../../_components/qty-stepper';

const PROBLEM: Record<QuoteLineProblem, string> = {
  unavailable: 'No longer available at this branch. Remove it.',
  cut_unavailable: 'That cut is no longer offered. Remove it and add it again.',
  weight_unavailable: 'That pack size is no longer offered. Remove it and add it again.',
  out_of_stock: 'Out of stock. Remove it.',
  insufficient_stock: 'Not enough stock. Lower the quantity.',
};

export function CartView({ branchId, branchName }: { branchId: string; branchName: string }) {
  const lines = useCartLines();
  const ready = useCartReady();
  const quote = useQuote(lines.length ? { branchId, fulfillment: 'pickup', lines: quoteLines(lines) } : null);

  if (!ready) return <p className="py-16 text-center text-muted-foreground">Loading your cart…</p>;
  if (!lines.length) {
    return (
      <div className="flex flex-col items-center py-16 text-center">
        <ShoppingCart className="h-12 w-12 text-muted-foreground" aria-hidden />
        <h1 className="mt-4 text-lg font-semibold text-brand-ink">Your cart is empty</h1>
        <p className="mt-1 text-sm text-muted-foreground">Fresh meat from our {branchName} is a few clicks away.</p>
        <Link href="/" className="mt-6 inline-flex h-12 items-center rounded-lg bg-primary px-8 text-sm font-semibold text-primary-foreground hover:bg-primary-hover">
          Start shopping
        </Link>
      </div>
    );
  }

  const data = quote.data;
  const priced = new Map(data?.lines.map((l) => [lineKey(l), l]));
  const subtotal = data ? data.subtotalCents + data.cutFeesCents : undefined;

  return (
    <>
      <h1 className="text-[26px] font-semibold text-brand-ink md:text-[32px]">Shopping cart</h1>
      <p className="text-sm text-muted-foreground">Prices and stock for {branchName}. Prices are per piece.</p>
      <div className="mt-5 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-6">
        <ul className="min-w-0 space-y-3">
          {lines.map((line) => (
            <CartRow key={lineKey(line)} line={line} quoted={priced.get(lineKey(line))} />
          ))}
        </ul>
        <section className="rounded-xl border border-border bg-card p-5 lg:sticky lg:top-28" aria-labelledby="cart-summary">
          <h2 id="cart-summary" className="text-lg font-semibold text-brand-ink">Order summary</h2>
          <div className="mt-3 flex items-baseline justify-between gap-2">
            <span className="text-sm text-muted-foreground">Subtotal</span>
            <span className="text-xl font-bold tabular-nums text-brand-ink">{subtotal === undefined ? '…' : peso(subtotal / 100)}</span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">Any delivery fee is added at checkout.</p>
          {quote.error && <p role="alert" className="mt-3 text-sm text-destructive">{refusalMessage(quote.error)}</p>}
          {data && data.belowMinOrderCents > 0 && (
            <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              Add {peso(data.belowMinOrderCents / 100)} more to reach the {peso(data.minOrderCents / 100)} minimum order.
            </p>
          )}
          <Link href="/checkout" className="mt-4 flex h-12 items-center justify-center rounded-lg bg-primary font-semibold text-primary-foreground hover:bg-primary-hover">
            Proceed to checkout
          </Link>
          <p className="mt-2 text-center text-xs text-muted-foreground">You log in at checkout.</p>
          <Link href="/" className="mt-2 flex min-h-11 items-center justify-center text-sm font-semibold text-primary hover:underline">Continue shopping</Link>
        </section>
      </div>
    </>
  );
}

function CartRow({ line, quoted }: { line: CartLine; quoted: QuoteLine | undefined }) {
  const key = lineKey(line);
  const name = quoted?.name ?? (quoted ? 'Item no longer available' : 'Loading…');
  const size = line.weightKg !== undefined ? gramsText(Math.round(line.weightKg * 1000)) : quoted?.size;
  const unit = line.weightKg !== undefined || !quoted?.unit ? 'pc' : UNIT_LABEL[quoted.unit];
  const each = quoted?.available
    ? packCents(quoted.unitCents, line.weightKg !== undefined, line.weightKg === undefined ? undefined : Math.round(line.weightKg * 1000))
    : undefined;

  return (
    <li className="grid grid-cols-[72px_minmax(0,1fr)] gap-3 rounded-xl border border-border bg-card p-4">
      <div className="relative h-[72px] w-[72px] overflow-hidden rounded-lg bg-muted text-3xl">
        <ProductImage image={quoted?.imageUrl ?? undefined} fill />
      </div>
      <div className="min-w-0">
        <p className="font-semibold leading-snug text-brand-ink">
          {name}
          {size && <span className="font-normal text-muted-foreground"> | {size}</span>}
        </p>
        {each !== undefined && (
          <p className="mt-0.5 text-sm">
            <span className="font-bold text-primary">{peso(each / 100)}</span> <span className="text-muted-foreground">/ {unit}</span>
            {quoted?.cutName && <span className="text-muted-foreground"> · {quoted.cutName}</span>}
          </p>
        )}
        {quoted?.reason && <p role="alert" className="mt-1 text-sm font-semibold text-destructive">{PROBLEM[quoted.reason]}</p>}
        <input
          key={line.note ?? ''}
          defaultValue={line.note ?? ''}
          maxLength={140}
          aria-label={`Note for ${name}`}
          placeholder="Add a note for the butcher"
          onBlur={(e) => updateCartLine(key, { note: e.target.value.trim() })}
          className="mt-2 h-10 w-full rounded-lg border border-dashed border-border bg-card px-3 text-base outline-none focus:border-solid focus:border-ring md:text-sm"
        />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <div className="w-36">
            <QtyStepper qty={line.qty} unit={unit} name={name} onChange={(qty) => updateCartLine(key, { qty })} />
          </div>
          <button type="button" onClick={() => removeFromCart(key)} className="min-h-11 text-sm text-muted-foreground underline underline-offset-4 hover:text-primary" aria-label={`Remove ${name}`}>
            Remove
          </button>
          <p className="ml-auto text-lg font-bold tabular-nums text-brand-ink">{quoted?.available ? peso(quoted.lineCents / 100) : '—'}</p>
        </div>
      </div>
    </li>
  );
}
