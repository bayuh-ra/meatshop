import { describe, expect, it } from 'vitest';
import type { Slot } from '../../lib/orders/slots';
import { nextAttempt, pickSlot } from '../../lib/orders/staff-slot';

const asap: Slot = { type: 'asap', slotStart: null, label: 'ASAP', remaining: 1, available: true };
const two: Slot = { type: 'scheduled', slotStart: '2027-03-10T06:00:00.000Z', label: '2 PM', remaining: 1, available: true };
const three: Slot = { type: 'scheduled', slotStart: '2027-03-10T07:00:00.000Z', label: '3 PM', remaining: 8, available: true };
const full = (s: Slot): Slot => ({ ...s, remaining: 0, available: false });
const order = (slot: Slot) => ({ slot: slot.label, slotStart: slot.slotStart ?? undefined, lines: [{ productId: 'p1', qty: 1 }] });

/** Saves with `submitted`, loses the response, then saves again once the list has been fetched anew. */
function retry(submitted: Slot, refetched: Slot[]) {
  const first = nextAttempt(undefined, order(submitted));
  const slot = pickSlot(refetched, submitted)!;
  return { first, slot, second: nextAttempt(first, order(slot)) };
}

describe('the time on a staff order', () => {
  it('starts on the first free time while nothing is picked', () => {
    expect(pickSlot([full(asap), two, three], null)).toEqual(two);
    expect(pickSlot([full(asap)], null)).toBeUndefined();
    expect(pickSlot([], null)).toBeUndefined();
  });

  it.each([
    ['filled its last seat', two, [asap, full(two), three]],
    ['dropped off the list', two, [asap, three]],
    ['was ASAP and filled up', asap, [full(asap), two]],
    ['was ASAP and the branch closed', asap, [two, three]],
  ])('keeps the time and the key on a retry when it %s', (_case, submitted, refetched) => {
    const { first, slot, second } = retry(submitted, refetched);
    expect(slot).toMatchObject({ slotStart: submitted.slotStart, label: submitted.label, available: false });
    expect(second).toEqual(first);
  });

  it('keeps a picked time that is still free, and a changed time gets a new key', () => {
    expect(pickSlot([asap, two, three], three)).toEqual(three);
    expect(nextAttempt(nextAttempt(undefined, order(two)), order(three)).key).not.toBe(nextAttempt(undefined, order(two)).key);
  });
});
