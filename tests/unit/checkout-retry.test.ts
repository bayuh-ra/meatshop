import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../lib/api-client';
import { attemptFor, clearAttempt, loadAttempt, pinSlot, sameCart, sendAttempt, type AttemptStore, type OrderDraft } from '../../lib/checkout';
import type { Slot } from '../../lib/orders/slots';

const ID = '11111111-1111-4111-8111-111111111111';
const BRANCH = '22222222-2222-4222-8222-222222222222';

const disk = new Map<string, string>();
const store: AttemptStore = {
  getItem: (k) => disk.get(k) ?? null,
  setItem: (k, v) => void disk.set(k, v),
  removeItem: (k) => void disk.delete(k),
};
beforeEach(() => disk.clear());

const draft = (over: Partial<OrderDraft> = {}): OrderDraft => ({
  branchId: BRANCH, fulfillment: 'pickup', paymentMethod: 'pay_at_pickup', slot: 'ASAP', lines: [{ productId: ID, qty: 2 }], ...over,
});

describe('the saved order attempt', () => {
  it('keeps its key for the same order, even after a reload', () => {
    const first = attemptFor(store, draft());
    expect(attemptFor(store, draft()).idempotencyKey).toBe(first.idempotencyKey);
    // What a reloaded page reads is the whole order, ready to send again.
    expect(loadAttempt(store)).toEqual(first);
  });

  it('takes a new key when the order changes, and after it is cleared', () => {
    const first = attemptFor(store, draft());
    const changed = attemptFor(store, draft({ slot: 'Later', slotStart: '2026-12-24T02:00:00.000Z' }));
    expect(changed.idempotencyKey).not.toBe(first.idempotencyKey);
    clearAttempt(store);
    expect(loadAttempt(store)).toBeUndefined();
    expect(attemptFor(store, draft()).idempotencyKey).not.toBe(first.idempotencyKey);
  });

  it('ignores anything unreadable', () => {
    disk.set('jms-checkout-attempt', '{"idempotencyKey":1}');
    expect(loadAttempt(store)).toBeUndefined();
    disk.set('jms-checkout-attempt', 'not json');
    expect(loadAttempt(store)).toBeUndefined();
  });
});

describe('sendAttempt', () => {
  const order = { id: 'o1' };

  it('returns the order and forgets the attempt', async () => {
    const input = attemptFor(store, draft());
    await expect(sendAttempt(store, input, async () => ({ order }))).resolves.toBe(order);
    expect(loadAttempt(store)).toBeUndefined();
  });

  it('is saved before it is sent, so a reload mid-request still finds it', async () => {
    const input = attemptFor(store, draft());
    disk.clear();
    await sendAttempt(store, input, async () => {
      expect(loadAttempt(store)).toEqual(input);
      return { order };
    });
  });

  it.each([
    ['the connection dropped', new ApiError(0, 'NETWORK')],
    ['the server failed', new ApiError(500, 'ERROR')],
    ['the login ran out', new ApiError(401, 'UNAUTHENTICATED')],
  ])('keeps the attempt to send again when %s', async (_case, error) => {
    const input = attemptFor(store, draft());
    const post = vi.fn().mockRejectedValueOnce(error).mockResolvedValue({ order });
    await expect(sendAttempt(store, input, post)).rejects.toBe(error);
    const saved = loadAttempt(store)!;
    expect(saved).toEqual(input);
    await sendAttempt(store, saved, post);
    expect(post.mock.calls[1][0].idempotencyKey).toBe(input.idempotencyKey);
  });

  it.each([400, 404])('forgets an attempt the server refused (%i), since no order was made', async (status) => {
    const input = attemptFor(store, draft());
    await expect(sendAttempt(store, input, async () => { throw new ApiError(status, 'VALIDATION'); })).rejects.toBeInstanceOf(ApiError);
    expect(loadAttempt(store)).toBeUndefined();
  });

  it('treats an answer without an order as a failure that can be sent again', async () => {
    const input = attemptFor(store, draft());
    await expect(sendAttempt(store, input, async () => ({}))).rejects.toBeInstanceOf(ApiError);
    expect(loadAttempt(store)).toEqual(input);
  });
});

describe('sameCart', () => {
  it('matches the same lines and quantities only', () => {
    const lines = [{ productId: ID, qty: 2, weightKg: 0.5 }];
    expect(sameCart(lines, [{ weightKg: 0.5, qty: 2, productId: ID }])).toBe(true);
    expect(sameCart(lines, [{ productId: ID, qty: 3, weightKg: 0.5 }])).toBe(false);
    expect(sameCart(lines, [...lines, { productId: BRANCH, qty: 1 }])).toBe(false);
  });
});

describe('pinSlot', () => {
  const slot = (slotStart: string | null, available = true): Slot => ({
    type: slotStart ? 'scheduled' : 'asap', slotStart, label: slotStart ?? 'ASAP', remaining: available ? 1 : 0, available,
  });
  const two = slot('2026-12-24T06:00:00.000Z');
  const three = slot('2026-12-24T07:00:00.000Z');

  it('picks the first free time once the times load', () => {
    expect(pinSlot(undefined, undefined)).toEqual({ pick: undefined, slot: undefined });
    expect(pinSlot([slot(null, false), two, three], undefined)).toEqual({ pick: two.slotStart, slot: two });
    expect(pinSlot([slot(null), two], undefined).pick).toBe('asap');
  });

  it('never moves to another time when the pinned one goes away', () => {
    expect(pinSlot([two, three], 'asap')).toEqual({ pick: 'asap', slot: undefined });
    expect(pinSlot([three], two.slotStart!)).toEqual({ pick: two.slotStart, slot: undefined });
  });

  it('keeps a pinned time that filled up, so it reads as not available', () => {
    const full = { ...two, available: false, remaining: 0 };
    expect(pinSlot([full, three], two.slotStart!).slot).toBe(full);
  });
});
