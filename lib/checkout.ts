// What the checkout page offers, what stops an order from being placed, and the input it sends. Pure, so the
// page and the tests share it. Advisory only: placeOrder checks everything again.
import { lineKey } from '../contexts/cart';
import { placeOrderSchema, type PlaceOrderInput } from '../schema/orders';
import { ApiError } from './api-client';
import type { QuoteResult } from '../services/quote';
import type { Slot } from './orders/slots';

export type CheckoutChoice = { fulfillment: PlaceOrderInput['fulfillment']; paymentMethod: PlaceOrderInput['paymentMethod'] };

/** Each way of getting the order has one way of paying: the rider collects cash, or the counter does. */
export function checkoutChoices(flags: { delivery: boolean; pickup: boolean; payCod: boolean; payPickup: boolean }): CheckoutChoice[] {
  return [
    ...(flags.delivery && flags.payCod ? [{ fulfillment: 'delivery', paymentMethod: 'cod' } as const] : []),
    ...(flags.pickup && flags.payPickup ? [{ fulfillment: 'pickup', paymentMethod: 'pay_at_pickup' } as const] : []),
  ];
}

export type CheckoutState = {
  /** Undefined when the branch offers nothing right now. */
  choice: CheckoutChoice | undefined;
  /** Total quantity across the cart lines. */
  itemCount: number;
  maxItems: number;
  codLimitCents: number;
  addressId: string | undefined;
  /** Undefined while the totals for this cart are not in yet. */
  quote: QuoteResult | undefined;
  /** Undefined while loading. */
  slots: Slot[] | undefined;
  /** The time picked; undefined when it is no longer on the list. */
  slot: Slot | undefined;
  acceptedTerms: boolean;
};

const pesos = (cents: number) => `₱${(cents / 100).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Why the order cannot be placed yet, most important first; empty when it can. */
export function checkoutProblems(s: CheckoutState): string[] {
  if (!s.choice) return ['This branch is not taking online orders right now'];
  const { fulfillment, paymentMethod } = s.choice;
  const problems: string[] = [];
  if (s.itemCount > s.maxItems) problems.push(`An order can have at most ${s.maxItems} items`);
  if (fulfillment === 'delivery' && !s.addressId) problems.push('Choose a delivery address');
  if (!s.quote) problems.push('Waiting for the totals');
  else {
    if (s.quote.lines.some((l) => !l.available)) problems.push('Remove the unavailable items from your cart');
    if (fulfillment === 'delivery' && s.addressId && !s.quote.deliverable) problems.push('This address is outside our delivery area');
    if (s.quote.belowMinOrderCents > 0) problems.push(`Add ${pesos(s.quote.belowMinOrderCents)} more to reach the ${pesos(s.quote.minOrderCents)} minimum order`);
    if (paymentMethod === 'cod' && s.quote.totalCents > s.codLimitCents) problems.push(`Cash on delivery is limited to ${pesos(s.codLimitCents)}`);
  }
  if (!s.slots) problems.push('Waiting for the available times');
  else if (!s.slots.length) problems.push(`This branch is not taking ${fulfillment} orders right now`);
  else if (!s.slot?.available) problems.push('Choose a time');
  if (!s.acceptedTerms) problems.push('Please accept the terms');
  return problems;
}

/** The body for POST /api/orders. No prices: the server works them out. */
export function buildOrderInput(draft: {
  branchId: string;
  choice: CheckoutChoice;
  slot: Slot;
  addressId?: string;
  riderNote?: string;
  lines: PlaceOrderInput['lines'];
}): OrderDraft {
  const { branchId, choice, slot, addressId, riderNote, lines } = draft;
  const delivery = choice.fulfillment === 'delivery';
  const landmark = riderNote?.trim();
  return {
    branchId,
    ...choice,
    slot: slot.label,
    ...(slot.slotStart && { slotStart: slot.slotStart }),
    ...(delivery && addressId && { addressId }),
    ...(delivery && landmark && { deliveryAddress: { landmark } }),
    lines,
  };
}

// ---- Sending an order, and sending it again ----
// An order is saved in this tab before it is sent. If no answer comes back, the same order goes out again with
// the same key, and the server returns the order it already made instead of making a second one.

export type OrderDraft = Omit<PlaceOrderInput, 'idempotencyKey'>;
export type AttemptStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const ATTEMPT_KEY = 'jms-checkout-attempt';

// Kept in memory too, for a browser that blocks or fills up sessionStorage.
const memory = new Map<string, string>();
export const tabStorage: AttemptStore = {
  getItem: (key) => {
    try {
      return sessionStorage.getItem(key) ?? memory.get(key) ?? null;
    } catch {
      return memory.get(key) ?? null;
    }
  },
  setItem: (key, value) => {
    memory.set(key, value);
    try {
      sessionStorage.setItem(key, value);
    } catch { /* the memory copy stands */ }
  },
  removeItem: (key) => {
    memory.delete(key);
    try {
      sessionStorage.removeItem(key);
    } catch { /* nothing was saved there */ }
  },
};

/** The order sent from this tab that has had no answer yet. */
export function loadAttempt(store: AttemptStore): PlaceOrderInput | undefined {
  try {
    return placeOrderSchema.safeParse(JSON.parse(store.getItem(ATTEMPT_KEY) ?? 'null')).data;
  } catch {
    return undefined;
  }
}

/** The draft with its key: the saved one if this is the same order, else a new one. Saves it. */
export function attemptFor(store: AttemptStore, draft: OrderDraft): PlaceOrderInput {
  const saved = loadAttempt(store);
  // Parsing both puts their fields in the same order.
  const same = saved && JSON.stringify(saved) === JSON.stringify(placeOrderSchema.parse({ ...draft, idempotencyKey: saved.idempotencyKey }));
  const input = same ? saved : { ...draft, idempotencyKey: crypto.randomUUID() };
  store.setItem(ATTEMPT_KEY, JSON.stringify(input));
  return input;
}

export function clearAttempt(store: AttemptStore): void {
  store.removeItem(ATTEMPT_KEY);
}

/**
 * Sends an order. It stays saved until the answer is known: an order came back, or the server refused it
 * (400 or 404, so none was made). Anything else may have made the order, so it can be sent again.
 */
export async function sendAttempt<T>(store: AttemptStore, input: PlaceOrderInput, post: (input: PlaceOrderInput) => Promise<{ order?: T }>): Promise<T> {
  store.setItem(ATTEMPT_KEY, JSON.stringify(input));
  try {
    const { order } = await post(input);
    if (!order) throw new ApiError(502, 'BAD_RESPONSE');
    clearAttempt(store);
    return order;
  } catch (err) {
    if (err instanceof ApiError && (err.status === 400 || err.status === 404)) clearAttempt(store);
    throw err;
  }
}

/** The same packs in the same quantities; notes aside. */
export function sameCart(a: PlaceOrderInput['lines'], b: PlaceOrderInput['lines']): boolean {
  const packs = (lines: PlaceOrderInput['lines']) => lines.map((l) => `${lineKey(l)}|${l.qty}`).sort().join();
  return packs(a) === packs(b);
}

// ---- The picked time ----

export const slotKey = (s: Slot) => s.slotStart ?? 'asap';

/**
 * Pins the first free time as soon as the times load, so a later refresh cannot move the order to another one.
 * `slot` is undefined when the pinned time is no longer on the list.
 */
export function pinSlot(slots: Slot[] | undefined, picked: string | undefined): { pick: string | undefined; slot: Slot | undefined } {
  const first = slots?.find((s) => s.available);
  const pick = picked ?? (first && slotKey(first));
  return { pick, slot: slots?.find((s) => slotKey(s) === pick) };
}
