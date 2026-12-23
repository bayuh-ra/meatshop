// The customer's cart: product, pack weight, cut, quantity and note — never prices (the server prices it).
// Saved in localStorage on this device. Read it from React with hooks/use-cart.ts.
import { placeOrderSchema, type OrderLineInput } from '../schema/orders';

export type CartLine = OrderLineInput;
export const CART_STORAGE_KEY = 'jms-cart-v1';
export const MAX_QTY = 99;

const lineSchema = placeOrderSchema.shape.lines.element;
const EMPTY: CartLine[] = [];
const listeners = new Set<() => void>();
let raw: string | null = null;
let lines: CartLine[] = EMPTY;
let storageFailed = false; // storage blocked or full: keep the cart in memory for this visit

/** One line per product + pack weight + cut. */
export function lineKey({ productId, weightKg, cutId }: Pick<CartLine, 'productId' | 'weightKg' | 'cutId'>): string {
  return `${productId}|${weightKg === undefined ? '' : Math.round(weightKg * 1000)}|${cutId ?? ''}`;
}

function parse(text: string | null): CartLine[] {
  try {
    const list: unknown = JSON.parse(text ?? '[]');
    if (!Array.isArray(list)) return EMPTY;
    return list.flatMap((item) => {
      const line = lineSchema.safeParse(item);
      return line.success ? [line.data] : [];
    });
  } catch {
    return EMPTY;
  }
}

/** The same array until the saved cart changes (this tab or another), as useSyncExternalStore needs. */
export function getCartLines(): CartLine[] {
  if (storageFailed) return lines;
  let text: string | null;
  try {
    text = localStorage.getItem(CART_STORAGE_KEY);
  } catch {
    return lines;
  }
  if (text !== raw) {
    raw = text;
    lines = parse(text);
  }
  return lines;
}

function save(next: CartLine[]) {
  lines = next;
  raw = JSON.stringify(next);
  try {
    localStorage.setItem(CART_STORAGE_KEY, raw);
    storageFailed = false;
  } catch {
    storageFailed = true;
  }
  listeners.forEach((fn) => fn());
}

export function subscribeCart(fn: () => void) {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => { if (e.key === CART_STORAGE_KEY || e.key === null) fn(); };
  globalThis.window?.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(fn);
    globalThis.window?.removeEventListener('storage', onStorage);
  };
}

/** Adding a line that is already there adds to its quantity. */
export function addToCart(line: CartLine) {
  const current = getCartLines();
  const key = lineKey(line);
  const found = current.find((l) => lineKey(l) === key);
  const merged: CartLine = {
    ...found,
    ...line,
    qty: Math.min((found?.qty ?? 0) + line.qty, MAX_QTY),
    note: line.note || found?.note,
  };
  if (!merged.note) delete merged.note;
  save(found ? current.map((l) => (l === found ? merged : l)) : [...current, merged]);
}

/** A quantity below 1 removes the line; an empty note removes the note. */
export function updateCartLine(key: string, patch: { qty?: number; note?: string }) {
  if (patch.qty !== undefined && patch.qty < 1) return removeFromCart(key);
  save(getCartLines().map((l) => {
    if (lineKey(l) !== key) return l;
    const next = { ...l, ...patch };
    next.qty = Math.min(next.qty, MAX_QTY);
    if (!next.note) delete next.note;
    return next;
  }));
}

export function removeFromCart(key: string) {
  save(getCartLines().filter((l) => lineKey(l) !== key));
}

export function clearCart() {
  save([]);
}

/** Items in the cart: the quantities of all lines. */
export const cartCount = (list: CartLine[]) => list.reduce((sum, l) => sum + l.qty, 0);
