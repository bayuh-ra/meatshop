// The staff New order screen's choice of time and the idempotency key of each save.
import type { Slot } from './slots';

/**
 * The time the order will be saved with. Only an unpicked choice moves to the first free time: a picked one
 * stays even when it has since filled up or passed, because it may be this very order that filled it. The
 * server returns a saved order for a repeated key before it looks at the slot.
 */
export function pickSlot(offered: Slot[], picked: Slot | null): Slot | undefined {
  if (!picked) return offered.find((s) => s.available);
  return offered.find((s) => s.slotStart === picked.slotStart) ?? { ...picked, remaining: null, available: false };
}

export type Attempt = { body: string; key: string };

/** An unchanged order keeps the key of its last attempt, so a retry cannot create a second one. */
export function nextAttempt(previous: Attempt | undefined, order: object): Attempt {
  const body = JSON.stringify(order);
  return previous?.body === body ? previous : { body, key: crypto.randomUUID() };
}
