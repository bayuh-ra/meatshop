import { describe, it, expect } from 'vitest';
import { canTransition, ALLOWED_TRANSITIONS } from '../../lib/orders/transitions';

describe('order status transitions (thin spine)', () => {
  it('allows the forward lifecycle', () => {
    expect(canTransition('placed', 'confirmed')).toBe(true);
    expect(canTransition('confirmed', 'out_for_delivery')).toBe(true);
    expect(canTransition('out_for_delivery', 'delivered')).toBe(true);
  });

  it('allows cancelling from any open state', () => {
    expect(canTransition('placed', 'cancelled')).toBe(true);
    expect(canTransition('confirmed', 'cancelled')).toBe(true);
    expect(canTransition('out_for_delivery', 'cancelled')).toBe(true);
  });

  it('rejects skipping steps', () => {
    expect(canTransition('placed', 'delivered')).toBe(false);
    expect(canTransition('placed', 'out_for_delivery')).toBe(false);
    expect(canTransition('confirmed', 'delivered')).toBe(false);
  });

  it('rejects leaving a terminal state', () => {
    expect(canTransition('delivered', 'confirmed')).toBe(false);
    expect(canTransition('cancelled', 'confirmed')).toBe(false);
    expect(ALLOWED_TRANSITIONS.delivered).toEqual([]);
    expect(ALLOWED_TRANSITIONS.cancelled).toEqual([]);
  });
});
