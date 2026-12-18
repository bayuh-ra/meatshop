import { describe, expect, it } from 'vitest';
import { costChanges, supplierSummaries } from '../../lib/product-costs';
import type { Delivery } from '../../types/product-history';

let n = 0;
const d = (day: string, unitCostCents: number, over: Partial<Delivery> = {}): Delivery => ({
  id: `l${++n}`, at: `2026-12-${day}T02:00:00.000Z`, number: `RCV-${day}`, branchId: 'A', branchName: 'Digos',
  supplierId: 's1', supplierName: 'Supplier A', quantity: 1000, unitCostCents, ...over,
});

describe('costChanges', () => {
  it('lists the first delivery, then only deliveries with a different cost, newest first', () => {
    const rows = costChanges([d('01', 24000), d('02', 24000), d('03', 25000), d('04', 24500)]);
    expect(rows.map((r) => [r.number, r.oldCents, r.newCents])).toEqual([
      ['RCV-04', 25000, 24500],
      ['RCV-03', 24000, 25000],
      ['RCV-01', null, 24000],
    ]);
  });

  it('compares each branch with its own last delivery', () => {
    const rows = costChanges([d('01', 24000), d('02', 30000, { branchId: 'B', branchName: 'Davao' }), d('03', 24000)]);
    expect(rows.map((r) => [r.branchName, r.oldCents, r.newCents])).toEqual([
      ['Davao', null, 30000],
      ['Digos', null, 24000],
    ]);
  });

  it('is empty without deliveries', () => expect(costChanges([])).toEqual([]));
});

describe('supplierSummaries', () => {
  it('sums per supplier, keeps the latest cost and puts the latest supplier first', () => {
    const b = { supplierId: 's2', supplierName: 'Supplier B' };
    const rows = supplierSummaries([d('01', 24000), d('02', 25000, b), d('03', 25500, { quantity: 2500 })]);
    expect(rows).toEqual([
      { supplierId: 's1', supplierName: 'Supplier A', lastAt: '2026-12-03T02:00:00.000Z', lastCostCents: 25500, deliveries: 2, quantity: 3500 },
      { supplierId: 's2', supplierName: 'Supplier B', lastAt: '2026-12-02T02:00:00.000Z', lastCostCents: 25000, deliveries: 1, quantity: 1000 },
    ]);
  });

  it('counts two lines of one receiving as one delivery', () => {
    expect(supplierSummaries([d('01', 24000), d('01', 24000)])[0]).toMatchObject({ deliveries: 1, quantity: 2000 });
  });

  it('keeps deliveries without a supplier together', () => {
    const none = { supplierId: null, supplierName: null };
    expect(supplierSummaries([d('01', 1, none), d('02', 2, none)])).toMatchObject([{ supplierId: null, deliveries: 2, lastCostCents: 2 }]);
  });
});
