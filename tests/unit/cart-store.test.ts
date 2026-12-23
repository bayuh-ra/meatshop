import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addToCart, CART_STORAGE_KEY, cartCount, clearCart, getCartLines, lineKey, MAX_QTY, removeFromCart, subscribeCart, updateCartLine,
} from '../../contexts/cart';
import { canOrder, cardControl, packCents } from '../../lib/cart-card';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const CUT = '33333333-3333-4333-8333-333333333333';

const disk = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => disk.get(k) ?? null,
  setItem: (k: string, v: string) => void disk.set(k, v),
});

beforeEach(() => { clearCart(); });

describe('cart store', () => {
  it('merges the same product, weight and cut', () => {
    addToCart({ productId: A, qty: 1, weightKg: 0.5, cutId: CUT, note: 'thin' });
    addToCart({ productId: A, qty: 2, weightKg: 0.5, cutId: CUT });
    expect(getCartLines()).toEqual([{ productId: A, qty: 3, weightKg: 0.5, cutId: CUT, note: 'thin' }]);
  });

  it('keeps a different weight or cut on its own line', () => {
    addToCart({ productId: A, qty: 1, weightKg: 0.5 });
    addToCart({ productId: A, qty: 1, weightKg: 1 });
    addToCart({ productId: A, qty: 1, weightKg: 0.5, cutId: CUT });
    addToCart({ productId: B, qty: 1 });
    expect(getCartLines()).toHaveLength(4);
  });

  it('updates quantity and note, caps quantity and removes at zero', () => {
    addToCart({ productId: A, qty: 1 });
    const key = lineKey({ productId: A });
    updateCartLine(key, { qty: 4, note: 'no fat' });
    expect(getCartLines()).toEqual([{ productId: A, qty: 4, note: 'no fat' }]);
    updateCartLine(key, { note: '' });
    expect(getCartLines()).toEqual([{ productId: A, qty: 4 }]);
    updateCartLine(key, { qty: 500 });
    expect(getCartLines()[0].qty).toBe(MAX_QTY);
    updateCartLine(key, { qty: 0 });
    expect(getCartLines()).toEqual([]);
  });

  it('removes one line and clears all', () => {
    addToCart({ productId: A, qty: 1 });
    addToCart({ productId: B, qty: 1 });
    removeFromCart(lineKey({ productId: A }));
    expect(getCartLines().map((l) => l.productId)).toEqual([B]);
    clearCart();
    expect(getCartLines()).toEqual([]);
  });

  it('counts items across lines', () => {
    addToCart({ productId: A, qty: 2, weightKg: 0.5 });
    addToCart({ productId: B, qty: 3 });
    expect(cartCount(getCartLines())).toBe(5);
  });

  it('persists, keeps a stable snapshot and tells subscribers', () => {
    const seen = vi.fn();
    const off = subscribeCart(seen);
    addToCart({ productId: A, qty: 1 });
    off();
    addToCart({ productId: B, qty: 1 });
    expect(seen).toHaveBeenCalledTimes(1);
    expect(JSON.parse(disk.get(CART_STORAGE_KEY)!)).toHaveLength(2);
    expect(getCartLines()).toBe(getCartLines());
  });

  it('drops stored lines that are not valid', () => {
    disk.set(CART_STORAGE_KEY, JSON.stringify([{ productId: A, qty: 1, priceCents: 1 }, { productId: 'demo-p1', qty: 1 }, { productId: B, qty: 0 }, null]));
    expect(getCartLines()).toEqual([{ productId: A, qty: 1 }]);
    disk.set(CART_STORAGE_KEY, '{broken');
    expect(getCartLines()).toEqual([]);
  });
});

describe('what a product card offers', () => {
  const plain = { id: A, soldByWeight: false, weightChoicesG: [] };
  const onePack = { id: A, soldByWeight: true, weightChoicesG: [500] };
  const twoPacks = { id: A, soldByWeight: true, weightChoicesG: [500, 1000] };

  it('never offers weighed goods that have no pack sizes', () => {
    const none = { id: A, soldByWeight: true, weightChoicesG: [] };
    expect(canOrder(none)).toBe(false);
    expect(cardControl(none, [])).toEqual({ kind: 'unavailable' });
  });

  it('adds the only pack size, then shows its stepper', () => {
    expect(cardControl(onePack, [])).toEqual({ kind: 'add', line: { productId: A, qty: 1, weightKg: 0.5 } });
    expect(cardControl(plain, [])).toEqual({ kind: 'add', line: { productId: A, qty: 1 } });
    const line = { productId: A, qty: 2, weightKg: 0.5, cutId: CUT };
    expect(cardControl(onePack, [line, { productId: B, qty: 1 }])).toEqual({ kind: 'stepper', line });
  });

  it('sends the shopper to the product page when there is a choice to make', () => {
    expect(cardControl(twoPacks, [])).toEqual({ kind: 'options', inCart: 0 });
    expect(cardControl(onePack, [{ productId: A, qty: 1, weightKg: 0.5 }, { productId: A, qty: 2, weightKg: 0.5, cutId: CUT }])).toEqual({ kind: 'options', inCart: 3 });
    expect(cardControl(onePack, [{ productId: A, qty: 1, weightKg: 1 }])).toEqual({ kind: 'options', inCart: 1 });
  });

  it('prices one pack of weighed goods from the per-kg price', () => {
    expect(packCents(34000, true, 500)).toBe(17000);
    expect(packCents(34000, false)).toBe(34000);
  });
});
