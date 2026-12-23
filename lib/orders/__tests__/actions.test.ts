import { describe, expect, it } from 'vitest';
import { orderActions } from '../actions';

const keys = (status: Parameters<typeof orderActions>[0]['status'], fulfillment: 'delivery' | 'pickup' = 'delivery', riderId: string | null = null) =>
  orderActions({ status, fulfillment, riderId }).map((a) => (a.disabled ? `${a.key}(off)` : a.key));

describe('orderActions', () => {
  it('confirms, then marks ready, before anything goes out', () => {
    expect(keys('placed')).toEqual(['confirm', 'cancel']);
    expect(keys('confirmed')).toEqual(['ready', 'cancel']);
    expect(keys('confirmed', 'pickup')).toEqual(['ready', 'cancel']);
  });

  it('needs a rider before a ready delivery goes out', () => {
    expect(keys('ready')).toEqual(['assign', 'out_for_delivery(off)', 'cancel']);
  });

  it('offers no reassign at ready, where the first rider wins', () => {
    expect(keys('ready', 'delivery', 'r1')).toEqual(['out_for_delivery', 'cancel']);
  });

  it('offers a replacement at ready when the assigned rider cannot deliver', () => {
    const actions = orderActions({ status: 'ready', fulfillment: 'delivery', riderId: 'r1', riderBlocked: true });
    expect(actions.map((a) => (a.disabled ? `${a.key}(off)` : a.key))).toEqual(['assign', 'out_for_delivery(off)', 'cancel']);
    expect(actions[0].label).toBe('Reassign rider');
  });

  it('collects a ready pickup order', () => {
    expect(keys('ready', 'pickup')).toEqual(['collected', 'cancel']);
  });

  it('finishes or fails an order on the road', () => {
    expect(keys('out_for_delivery', 'delivery', 'r1')).toEqual(['delivered', 'failed', 'cancel']);
  });

  it('reassigns, re-sends or cancels a failed delivery', () => {
    const actions = orderActions({ status: 'failed_delivery', fulfillment: 'delivery', riderId: 'r1' });
    expect(actions.map((a) => a.key)).toEqual(['assign', 'out_for_delivery', 'cancel']);
    expect(actions[0].label).toBe('Reassign rider');
    expect(keys('failed_delivery')).toEqual(['assign', 'out_for_delivery(off)', 'cancel']);
  });

  it('offers nothing on a finished order', () => {
    expect(keys('delivered')).toEqual([]);
    expect(keys('collected', 'pickup')).toEqual([]);
    expect(keys('cancelled')).toEqual([]);
  });
});
