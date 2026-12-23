import { describe, expect, it } from 'vitest';
import { buildOrderInput, checkoutChoices, checkoutProblems, type CheckoutState } from '../../lib/checkout';
import { placeOrderSchema } from '../../schema/orders';
import type { QuoteResult } from '../../services/quote';

const ID = '11111111-1111-4111-8111-111111111111';
const BRANCH = '22222222-2222-4222-8222-222222222222';
const ADDRESS = '33333333-3333-4333-8333-333333333333';

const all = { delivery: true, pickup: true, payCod: true, payPickup: true };

describe('checkoutChoices', () => {
  it('pairs delivery with cash on delivery and pickup with paying at pickup', () => {
    expect(checkoutChoices(all)).toEqual([
      { fulfillment: 'delivery', paymentMethod: 'cod' },
      { fulfillment: 'pickup', paymentMethod: 'pay_at_pickup' },
    ]);
  });

  it.each([
    ['cash on delivery is off', { payCod: false }, ['pickup']],
    ['pay at pickup is off', { payPickup: false }, ['delivery']],
    ['the branch has no pickup', { pickup: false }, ['delivery']],
    ['the branch does not deliver, or delivery is paused', { delivery: false }, ['pickup']],
    ['both payments are off', { payCod: false, payPickup: false }, []],
  ] as const)('%s', (_case, over, left) => {
    expect(checkoutChoices({ ...all, ...over }).map((c) => c.fulfillment)).toEqual(left);
  });
});

const quote = (over: Partial<QuoteResult> = {}): QuoteResult => ({
  lines: [{ productId: ID, available: true, unitCents: 10000, lineCents: 60000, estWeightG: null }],
  subtotalCents: 60000, cutFeesCents: 0, deliveryFeeCents: 9000, totalCents: 69000,
  deliverable: true, belowMinOrderCents: 0, minOrderCents: 50000, ...over,
});

const state = (over: Partial<CheckoutState> = {}): CheckoutState => ({
  choice: { fulfillment: 'delivery', paymentMethod: 'cod' },
  itemCount: 6, maxItems: 60, codLimitCents: 500000,
  addressId: ADDRESS, quote: quote(),
  slots: [{ type: 'asap', slotStart: null, label: 'ASAP', remaining: 3, available: true }],
  slot: { type: 'asap', slotStart: null, label: 'ASAP', remaining: 3, available: true },
  acceptedTerms: true,
  ...over,
});

describe('checkoutProblems', () => {
  it('lets a complete order through', () => {
    expect(checkoutProblems(state())).toEqual([]);
  });

  it.each([
    ['nothing is offered', { choice: undefined }, /not taking online orders/],
    ['the cart is below the minimum', { quote: quote({ belowMinOrderCents: 12550 }) }, /₱125\.50 more/],
    ['the address is outside the area', { quote: quote({ deliverable: false }) }, /outside our delivery area/],
    ['a line is unavailable', { quote: quote({ lines: [{ productId: ID, available: false, reason: 'out_of_stock', unitCents: 0, lineCents: 0, estWeightG: null }] }) }, /unavailable items/],
    ['the total is over the cash limit', { codLimitCents: 68999 }, /₱689\.99/],
    ['there are too many items', { maxItems: 5 }, /at most 5 items/],
    ['the totals are not ready', { quote: undefined }, /totals/],
    ['delivery has no address', { addressId: undefined }, /address/],
    ['there are no times at all', { slots: [], slot: undefined }, /not taking delivery orders/],
    ['the picked time is gone', { slot: undefined }, /Choose a time/],
    ['the picked time is full', { slot: { type: 'asap' as const, slotStart: null, label: 'ASAP', remaining: 0, available: false } }, /Choose a time/],
    ['the terms are not accepted', { acceptedTerms: false }, /accept the terms/],
  ])('blocks when %s', (_case, over, message) => {
    expect(checkoutProblems(state(over)).join(' | ')).toMatch(message);
  });

  it('does not ask for an address or apply the cash limit on pickup', () => {
    const pickup = state({ choice: { fulfillment: 'pickup', paymentMethod: 'pay_at_pickup' }, addressId: undefined, codLimitCents: 1 });
    expect(checkoutProblems(pickup)).toEqual([]);
  });
});

describe('buildOrderInput', () => {
  const lines = [{ productId: ID, qty: 2, note: 'thin' }];
  const base = { idempotencyKey: ID, branchId: BRANCH, lines };

  it('sends the saved address id, the rider note and the scheduled time', () => {
    const input = buildOrderInput({
      ...base, choice: { fulfillment: 'delivery', paymentMethod: 'cod' }, addressId: ADDRESS, riderNote: '  Blue gate ',
      slot: { type: 'scheduled', slotStart: '2026-12-24T02:00:00.000Z', label: 'Thu, Dec 24, 10:00 AM – 11:00 AM', remaining: null, available: true },
    });
    expect(placeOrderSchema.parse(input)).toEqual({
      idempotencyKey: ID, branchId: BRANCH, fulfillment: 'delivery', paymentMethod: 'cod', lines,
      slot: 'Thu, Dec 24, 10:00 AM – 11:00 AM', slotStart: '2026-12-24T02:00:00.000Z',
      addressId: ADDRESS, deliveryAddress: { landmark: 'Blue gate' },
    });
  });

  it('leaves out the address and time start for an ASAP pickup', () => {
    const input = buildOrderInput({
      ...base, choice: { fulfillment: 'pickup', paymentMethod: 'pay_at_pickup' }, addressId: ADDRESS, riderNote: 'x',
      slot: { type: 'asap', slotStart: null, label: 'ASAP', remaining: null, available: true },
    });
    expect(input).toEqual({ idempotencyKey: ID, branchId: BRANCH, fulfillment: 'pickup', paymentMethod: 'pay_at_pickup', slot: 'ASAP', lines });
  });
});
