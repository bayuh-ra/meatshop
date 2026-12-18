import { describe, expect, it } from 'vitest';
import { nextItemCode } from '../../lib/item-code';

describe('nextItemCode', () => {
  it.each([
    ['uses the lowest missing number', ['Item-00020', 'Item-00022', 'Item-00024'], 'Item-00021'],
    ['goes one past the last number when none is missing', ['Item-00021', 'Item-00020'], 'Item-00022'],
    ['never goes below the lowest code (iBS still uses some of those)', ['Item-00019', 'Item-00020'], 'Item-00021'],
    ['ignores codes of another shape', ['KCP', 'Item-12X', '4800016644290', 'Item-00005'], 'Item-00006'],
    ['reads any letter case and zero padding', ['ITEM-00001', 'item-2', 'Item-00003'], 'Item-00004'],
    ['grows past five digits', ['Item-99999'], 'Item-100000'],
    ['starts at 1 in an empty shop', [], 'Item-00001'],
  ])('%s', (_name, used, next) => expect(nextItemCode(used)).toBe(next));
});
