import { describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/db', () => ({ prisma: {} }));

import { findTopLevelCategoryIds } from '../../prisma/helper/cut';

describe('findTopLevelCategoryIds', () => {
  it('locks the top-level categories it returns (FOR SHARE), so a parent change waits for the cut save', async () => {
    const $queryRaw = vi.fn().mockResolvedValue([{ id: 'c1' }]);
    const ids = await findTopLevelCategoryIds(['c1', 'c2'], { $queryRaw } as never);
    expect(ids).toEqual(['c1']);
    const sql = ($queryRaw.mock.calls[0][0] as TemplateStringsArray).join('?');
    expect(sql).toMatch(/parent_id IS NULL/);
    expect(sql).toMatch(/FOR SHARE/);
    expect($queryRaw.mock.calls[0][1]).toEqual(['c1', 'c2']);
  });
});
