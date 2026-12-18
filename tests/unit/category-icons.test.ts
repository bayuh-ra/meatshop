import { describe, expect, it } from 'vitest';
import { categoryIconKey } from '../../constants/category-icons';

describe('categoryIconKey', () => {
  it.each([
    ['Chicken', 'chicken'],
    ['Pork', 'pork'],
    ['Processed', 'processed'],
    ['Pet food', 'pet'],
    ['Rice', 'rice'],
    ['Beef', 'beef'],
    ['Processed pork', 'processed'],
    ['Hot dogs', 'processed'],
  ])('%s → %s', (name, key) => expect(categoryIconKey(name)).toBe(key));

  it('gives unknown names the basket, and does not match inside other words', () => {
    expect(categoryIconKey('Condiments')).toBe('other');
    expect(categoryIconKey('Low prices')).toBe('other');
  });
});
