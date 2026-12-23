'use client';

import { useState } from 'react';
import { ShoppingCart } from 'lucide-react';
import { addToCart, lineKey, updateCartLine } from '@/contexts/cart';
import { useCartLines } from '@/hooks/use-cart';
import { canOrder, packCents } from '@/lib/cart-card';
import type { CutFeeType } from '@/prisma/generated/enums';
import { peso } from '@/lib/logic';
import { cutFeeCents } from '@/lib/orders/line-amount';
import { cn } from '@/lib/utils';
import { UNIT_LABEL } from '@/schema/shop';
import type { ShopProductDetail } from '@/services/shop';
import { gramsText, priceText } from '../../../_components/format';
import { QtyStepper } from '../../../_components/qty-stepper';

type Cut = ShopProductDetail['cutOptions'][number];
type Props = { product: Pick<ShopProductDetail, 'id' | 'name' | 'priceCents' | 'unit' | 'soldByWeight' | 'weightChoicesG' | 'cutOptions'> };

const chip = (on: boolean) => cn('min-h-10 rounded-full px-4 text-sm font-medium ring-1', on ? 'bg-primary text-white ring-primary' : 'bg-card text-brand-ink ring-border');

const feeText = (c: Cut) =>
  c.feeType === 'free' || !c.feeCents ? 'free' : `+${peso(c.feeCents / 100)}${c.feeType === 'per_kg' ? '/kg' : c.feeType === 'per_piece' ? '/pc' : ''}`;

/** Price, pack size, cut, note and add to cart for one product. */
export function OrderBox({ product }: Props) {
  const lines = useCartLines();
  const [grams, setGrams] = useState<number | undefined>(product.soldByWeight ? product.weightChoicesG[0] : undefined);
  const [cutId, setCutId] = useState<string | undefined>(product.cutOptions[0]?.id);
  const [draft, setDraft] = useState('');

  if (!canOrder(product)) {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-xl font-bold text-primary">{peso(product.priceCents / 100)} / kg</p>
        <p className="rounded-xl bg-card p-4 text-sm text-muted-foreground">Not available to order online yet</p>
      </div>
    );
  }

  const choice = { productId: product.id, weightKg: grams === undefined ? undefined : grams / 1000, cutId };
  const key = lineKey(choice);
  const line = lines.find((l) => lineKey(l) === key);
  const unit = grams === undefined ? UNIT_LABEL[product.unit] : 'pc';
  const cents = packCents(product.priceCents, product.soldByWeight, grams);
  const cut = product.cutOptions.find((c) => c.id === cutId);
  const fee = cutFeeCents(cut && { feeCents: cut.feeCents, feeType: cut.feeType as CutFeeType }, { qty: 1, weightKg: choice.weightKg });
  const others = lines.filter((l) => l.productId === product.id && l !== line).reduce((sum, l) => sum + l.qty, 0);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="text-2xl font-bold text-primary">
          {peso(cents / 100)} <span className="text-sm font-medium text-brand-ink/70">/ {unit}{grams !== undefined && ` · ${gramsText(grams)}`}</span>
        </p>
        {grams !== undefined && <p className="text-xs text-muted-foreground">{priceText(product.priceCents, 'kg')}</p>}
      </div>

      {grams !== undefined && (
        <fieldset>
          <legend className="mb-1.5 text-sm font-semibold text-brand-ink">Pack size</legend>
          <div className="flex flex-wrap gap-2">
            {product.weightChoicesG.map((g) => <button key={g} type="button" aria-pressed={g === grams} className={chip(g === grams)} onClick={() => setGrams(g)}>{gramsText(g)}</button>)}
          </div>
        </fieldset>
      )}

      {product.cutOptions.length > 0 && (
        <fieldset>
          <legend className="mb-1.5 text-sm font-semibold text-brand-ink">Cut (optional)</legend>
          <div className="flex flex-wrap gap-2">
            {product.cutOptions.map((c) => <button key={c.id} type="button" aria-pressed={c.id === cutId} className={chip(c.id === cutId)} onClick={() => setCutId(c.id)}>{c.name} · {feeText(c)}</button>)}
            <button type="button" aria-pressed={!cutId} className={chip(!cutId)} onClick={() => setCutId(undefined)}>No cut</button>
          </div>
        </fieldset>
      )}

      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold text-brand-ink">Note (optional)</span>
        <textarea
          rows={2}
          maxLength={500}
          value={line ? (line.note ?? '') : draft}
          onChange={(e) => (line ? updateCartLine(key, { note: e.target.value }) : setDraft(e.target.value))}
          placeholder="Slice thin for sinigang"
          className="w-full rounded-xl border border-border bg-card p-3 text-base text-brand-ink outline-none focus:ring-2 focus:ring-ring md:text-sm"
        />
      </label>

      {line ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold text-emerald-700">In your cart: {line.qty} {unit}</p>
          <QtyStepper qty={line.qty} unit={unit} name={product.name} onChange={(qty) => updateCartLine(key, { qty })} />
        </div>
      ) : (
        <button
          type="button"
          className="flex h-12 items-center justify-center gap-2 rounded-lg bg-primary text-sm font-semibold text-white hover:bg-primary-hover"
          onClick={() => {
            addToCart({ ...choice, qty: 1, note: draft.trim() || undefined });
            setDraft('');
          }}
        >
          <ShoppingCart className="h-4 w-4" aria-hidden />
          Add to cart · {peso((cents + fee) / 100)}
        </button>
      )}
      {others > 0 && <p className="text-xs text-muted-foreground">Also in your cart: {others} with another size or cut.</p>}
    </div>
  );
}
