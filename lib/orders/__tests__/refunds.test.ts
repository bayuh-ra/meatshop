import { describe, expect, it } from 'vitest';
import { canRefundOrder, refundDraft, refundLines, showRefundPanel, toCents } from '../refunds';

describe('showRefundPanel', () => {
  const delivered = { status: 'delivered', paymentStatus: 'unpaid' } as const;

  it('needs orders:update', () => {
    expect(showRefundPanel(['orders:read', 'orders:update'], delivered)).toBe(true);
    expect(showRefundPanel(['orders:read', 'orders:create'], delivered)).toBe(false);
    expect(showRefundPanel([], delivered)).toBe(false);
  });

  it('shows only once money has been taken', () => {
    expect(canRefundOrder({ status: 'collected', paymentStatus: 'unpaid' })).toBe(true);
    expect(canRefundOrder({ status: 'cancelled', paymentStatus: 'paid' })).toBe(true);
    for (const status of ['placed', 'confirmed', 'ready', 'out_for_delivery', 'failed_delivery', 'cancelled'] as const) {
      expect(showRefundPanel(['orders:update'], { status, paymentStatus: 'unpaid' }), status).toBe(false);
    }
  });
});

describe('refundLines', () => {
  it('takes off what was refunded and gives a dropped line nothing', () => {
    const items = [
      { id: 'a', pickStatus: 'picked' as const, finalPriceCents: 20000 },
      { id: 'b', pickStatus: 'removed' as const, finalPriceCents: 5000 },
    ];
    const past = [{ refundItems: [{ orderItemId: 'a', amountCents: 5000, restock: false }] }, { refundItems: [{ orderItemId: 'a', amountCents: 1000, restock: true }] }];
    expect(refundLines(items, past).map((l) => [l.remainingCents, l.restocked])).toEqual([[14000, true], [0, false]]);
  });
});

describe('toCents', () => {
  it('reads pesos with up to two decimals and refuses the rest', () => {
    expect([toCents('200'), toCents('0.1'), toCents(' 1.15 ')]).toEqual([20000, 10, 115]);
    for (const bad of ['', '0', '-5', '1.234', '1e3', 'ten', '1,000']) expect(toCents(bad), bad).toBeNull();
  });
});

describe('refundDraft', () => {
  const base = { reason: 'Spoiled', restock: true, leftCents: 25000 };

  it('sends the amount the staff member saw for a full refund', () => {
    expect(refundDraft({ ...base, mode: 'full', picked: {}, amount: '' }))
      .toEqual({ request: { kind: 'full', amountCents: 25000, reason: 'Spoiled', restock: true } });
  });

  it('adds up the chosen lines', () => {
    expect(refundDraft({ ...base, mode: 'items', picked: { a: '200', b: '0.50' }, amount: '999' })).toEqual({
      request: { kind: 'partial', items: [{ orderItemId: 'a', amountCents: 20000 }, { orderItemId: 'b', amountCents: 50 }], amountCents: 20050, reason: 'Spoiled', restock: true },
    });
  });

  it('never restocks a bare amount', () => {
    expect(refundDraft({ ...base, mode: 'amount', picked: { a: '200' }, amount: '90' }))
      .toEqual({ request: { kind: 'partial', amountCents: 9000, reason: 'Spoiled', restock: false } });
  });

  it('says what is missing or too much', () => {
    const error = (patch: Partial<Parameters<typeof refundDraft>[0]>) => refundDraft({ ...base, mode: 'amount', picked: {}, amount: '1', ...patch });
    expect(error({ amount: '' })).toHaveProperty('error');
    expect(error({ amount: '250.01' })).toHaveProperty('error');
    expect(error({ mode: 'items' })).toHaveProperty('error');
    expect(error({ mode: 'items', picked: { a: 'x' } })).toHaveProperty('error');
    expect(error({ reason: '  ' })).toHaveProperty('error');
    expect(error({ mode: 'full', leftCents: 0 })).toHaveProperty('error');
  });
});
