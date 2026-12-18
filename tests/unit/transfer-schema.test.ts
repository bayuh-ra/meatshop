import { describe, expect, it } from 'vitest';
import { transferActionSchema, transferSchema } from '../../schema/inventory';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const P = '33333333-3333-4333-8333-333333333333';
const ok = { mode: 'send', fromBranchId: A, toBranchId: B, lines: [{ productId: P, quantity: '1.2' }] };

describe('transferSchema', () => {
  it('accepts a send or a request; a blank note is dropped', () => {
    expect(transferSchema.parse({ ...ok, note: '  ' })).toEqual(ok);
    expect(transferSchema.parse({ ...ok, mode: 'request', note: 'Weekend' })).toMatchObject({ mode: 'request', note: 'Weekend' });
  });

  it('refuses the same branch on both sides (on toBranchId)', () => {
    const r = transferSchema.safeParse({ ...ok, toBranchId: A });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]).toMatchObject({ path: ['toBranchId'], message: 'Pick a different branch' });
  });

  it('refuses no lines, a product twice, a bad mode and text quantities', () => {
    expect(transferSchema.safeParse({ ...ok, lines: [] }).success).toBe(false);
    expect(transferSchema.safeParse({ ...ok, lines: [ok.lines[0], ok.lines[0]] }).success).toBe(false);
    expect(transferSchema.safeParse({ ...ok, mode: 'move' }).success).toBe(false);
    expect(transferSchema.safeParse({ ...ok, lines: [{ productId: P, quantity: 'abc' }] }).success).toBe(false);
  });
});

describe('transferActionSchema', () => {
  it('accepts dispatch, decline, receive and cancel only', () => {
    for (const action of ['dispatch', 'decline', 'receive', 'cancel']) expect(transferActionSchema.parse({ action })).toEqual({ action });
    expect(transferActionSchema.safeParse({ action: 'approve' }).success).toBe(false);
    expect(transferActionSchema.safeParse({}).success).toBe(false);
  });
});
