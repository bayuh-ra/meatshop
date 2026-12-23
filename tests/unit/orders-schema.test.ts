import { describe, it, expect } from 'vitest';
import { placeOrderSchema } from '../../schema/orders';

const base = {
  idempotencyKey: '0192f0a0-0000-7000-8000-000000000001',
  branchId: '0192f0a0-0000-7000-8000-000000000002',
  fulfillment: 'delivery' as const,
  paymentMethod: 'cod' as const,
  slot: 'Today 2:00-3:00 PM',
  lines: [{ productId: '0192f0a0-0000-7000-8000-000000000003', qty: 2 }],
};

describe('placeOrderSchema', () => {
  it('accepts a valid delivery order', () => {
    expect(placeOrderSchema.safeParse(base).success).toBe(true);
  });

  it('accepts a valid pickup order', () => {
    const r = placeOrderSchema.safeParse({ ...base, fulfillment: 'pickup', paymentMethod: 'pay_at_pickup' });
    expect(r.success).toBe(true);
  });

  it('rejects an empty cart', () => {
    expect(placeOrderSchema.safeParse({ ...base, lines: [] }).success).toBe(false);
  });

  it('rejects a disallowed payment method', () => {
    expect(placeOrderSchema.safeParse({ ...base, paymentMethod: 'gcash' }).success).toBe(false);
  });

  it('rejects a line with no quantity', () => {
    expect(placeOrderSchema.safeParse({ ...base, lines: [{ productId: base.lines[0].productId, qty: 0 }] }).success).toBe(false);
  });

  it.each([['over 200 characters', 'x'.repeat(201)], ['not text', 42]])('rejects a landmark that is %s instead of cutting or dropping it', (_, landmark) => {
    expect(placeOrderSchema.safeParse({ ...base, deliveryAddress: { landmark } }).success).toBe(false);
  });

  it('accepts a landmark of 200 characters', () => {
    expect(placeOrderSchema.safeParse({ ...base, deliveryAddress: { landmark: 'x'.repeat(200) } }).success).toBe(true);
  });

  it('strips/rejects client-supplied price fields (never trust client totals)', () => {
    expect(placeOrderSchema.safeParse({ ...base, totalCents: 1, subtotalCents: 1 }).success).toBe(false);
  });
});
