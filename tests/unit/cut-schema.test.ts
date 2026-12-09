import { describe, expect, it } from 'vitest';
import { cutSchema, toCents, updateCutSchema } from '../../schema/cut';

const CAT = '0196f0a0-0000-7000-8000-000000000001';
const base = { name: 'Sliced', feeType: 'per_kg', fee: 20, prepMins: 5, categoryIds: [CAT] };
const feeError = (v: object) => cutSchema.safeParse({ ...base, ...v }).error?.flatten().fieldErrors.fee;

describe('cutSchema', () => {
  it('requires a name', () => expect(cutSchema.safeParse({ ...base, name: '  ' }).success).toBe(false));
  it('rejects a name over 60', () => expect(cutSchema.safeParse({ ...base, name: 'x'.repeat(61) }).success).toBe(false));

  it('per_kg needs an amount', () => expect(feeError({ fee: 0 })).toEqual(['Enter the add-on amount, or choose Free']));
  it('per_piece needs an amount', () => expect(feeError({ feeType: 'per_piece', fee: '' })).toEqual(['Enter the add-on amount, or choose Free']));
  it('caps the amount', () => expect(feeError({ fee: 10000.01 })).toEqual(['Use ₱10,000 or less']));
  it('allows 10000', () => expect(cutSchema.safeParse({ ...base, fee: 10000 }).success).toBe(true));
  it('rejects 3 decimals', () => expect(feeError({ fee: 12.505 })).toEqual(['Use at most 2 decimals']));
  it('accepts "12.50" as 12.5', () => expect(cutSchema.parse({ ...base, fee: '12.50' }).fee).toBe(12.5));
  it('free accepts an empty amount', () => expect(cutSchema.parse({ ...base, feeType: 'free', fee: '' }).fee).toBe(0));
  it('rejects an unknown fee type', () => expect(cutSchema.safeParse({ ...base, feeType: 'per_pack' }).success).toBe(false));

  it.each([241, -1, 1.5])('rejects %s prep minutes', (prepMins) => expect(cutSchema.safeParse({ ...base, prepMins }).success).toBe(false));
  it.each([0, 240])('allows %s prep minutes', (prepMins) => expect(cutSchema.safeParse({ ...base, prepMins }).success).toBe(true));
  it('defaults prep minutes to 0', () => expect(cutSchema.parse({ ...base, prepMins: undefined }).prepMins).toBe(0));

  it('needs a category', () =>
    expect(cutSchema.safeParse({ ...base, categoryIds: [] }).error?.flatten().fieldErrors.categoryIds).toEqual(['Offer it on at least one category']));
  it('defaults isActive true', () => expect(cutSchema.parse(base).isActive).toBe(true));
  it('instructions over 300 fail', () => expect(cutSchema.safeParse({ ...base, instructions: 'x'.repeat(301) }).success).toBe(false));
  it('drops code sent by the client', () => expect('code' in cutSchema.parse({ ...base, code: '0009' })).toBe(false));
});

describe('updateCutSchema', () => {
  it('update rejects an empty body', () => expect(updateCutSchema.safeParse({}).success).toBe(false));
  it('update "" instructions → null', () => expect(updateCutSchema.parse({ instructions: '' }).instructions).toBeNull());
  it('update checks the fee rule when type and amount come together', () =>
    expect(updateCutSchema.safeParse({ feeType: 'per_kg', fee: 0 }).success).toBe(false));
  it('update accepts a name alone', () => expect(updateCutSchema.safeParse({ name: 'Thin sliced' }).success).toBe(true));
  it('update with only a name leaves fee and prep minutes unset', () =>
    expect(updateCutSchema.parse({ name: 'Thin sliced' })).toEqual({ name: 'Thin sliced' }));
  it('update still needs a category when categories are sent', () =>
    expect(updateCutSchema.safeParse({ categoryIds: [] }).success).toBe(false));
});

describe('toCents', () => {
  it('converts pesos', () => {
    expect(toCents(12.5)).toBe(1250);
    expect(toCents(0.29)).toBe(29);
  });
});
