import { describe, expect, it } from 'vitest';
import { changedFields } from '../../lib/changed-fields';

describe('changedFields', () => {
  it('sends only what was changed, so an old form cannot undo someone else', () =>
    expect(changedFields({ description: 'a', isActive: false, posName: 'X' }, { description: 'b', isActive: false, posName: 'X' })).toEqual({ description: 'b' }));
  it('compares lists by their items', () => {
    expect(changedFields({ cuts: ['a', 'b'] }, { cuts: ['a', 'b'] })).toEqual({});
    expect(changedFields({ cuts: ['a', 'b'] }, { cuts: ['a'] })).toEqual({ cuts: ['a'] });
  });
  it('keeps a wrong number, so the server can refuse it', () => expect(changedFields({ min: null }, { min: NaN })).toEqual({ min: NaN }));
});
