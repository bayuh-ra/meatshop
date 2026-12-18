// The demo module switches must not hide the pages that now run on the real database.
import { describe, expect, it } from 'vitest';
import { moduleForPath } from '../../lib/platform';

describe('moduleForPath', () => {
  it.each(['/internal/customers', '/internal/catalog/pricing', '/internal/inventory'])('%s belongs to no demo module (real page)', (path) => {
    expect(moduleForPath(path)).toBeUndefined();
  });

  it('still maps a demo page to its module', () => {
    expect(moduleForPath('/internal/promotions')).toBe('promotions');
  });
});
