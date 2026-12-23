// What the checkout page offers, what stops an order from being placed, and the input it sends. Pure, so the
// page and the tests share it. Advisory only: placeOrder checks everything again.
import type { PlaceOrderInput } from '../schema/orders';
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
  idempotencyKey: string;
  branchId: string;
  choice: CheckoutChoice;
  slot: Slot;
  addressId?: string;
  riderNote?: string;
  lines: PlaceOrderInput['lines'];
}): PlaceOrderInput {
  const { idempotencyKey, branchId, choice, slot, addressId, riderNote, lines } = draft;
  const delivery = choice.fulfillment === 'delivery';
  const landmark = riderNote?.trim();
  return {
    idempotencyKey,
    branchId,
    ...choice,
    slot: slot.label,
    ...(slot.slotStart && { slotStart: slot.slotStart }),
    ...(delivery && addressId && { addressId }),
    ...(delivery && landmark && { deliveryAddress: { landmark } }),
    lines,
  };
}
