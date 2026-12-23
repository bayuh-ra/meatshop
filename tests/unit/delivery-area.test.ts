// The area (barangay) shown for a drop-off on the dispatch board and the rider screens.
import { describe, expect, it } from 'vitest';
import { buildBoard } from '../../app/internal/delivery/dispatch/_components/board';
import { areaOf } from '../../app/rider/_components/flow';
import type { OrderRow } from '../../prisma/helper/order';
import type { RiderJob } from '../../types/rider-app';

// A saved address is written "street, barangay, city, province, postal code".
const saved = { line: 'Rizal Ave, Dawis, Digos City, Davao del Sur, 8002', barangayName: 'Dawis', provinceName: 'Davao del Sur' };
const typed = { line: 'Purok 3, Aplaya, Digos City' };

const boardArea = (deliveryAddress: Record<string, string>) => {
  const order = { id: 'o1', branchId: 'b1', fulfillment: 'delivery', status: 'ready', riderId: null, orderEvents: [], placedAt: new Date(), maxDeliveryMins: 60, deliveryAddress };
  return buildBoard([order as unknown as OrderRow], [], { id: 'b1', lat: null, lng: null, limit: 60 } as never, Date.now()).waiting[0].area;
};
const riderArea = (job: { addressLine: string; barangayName: string | null }) => areaOf(job as RiderJob);

describe('drop-off area', () => {
  it('is the barangay of a saved address on the dispatch board, not the province', () => {
    expect(boardArea(saved)).toBe('Dawis');
  });

  it('is the barangay of a saved address on the rider screens, not the province', () => {
    expect(riderArea({ addressLine: saved.line, barangayName: saved.barangayName })).toBe('Dawis');
  });

  it('is still read from the line of a typed address', () => {
    expect(boardArea(typed)).toBe('Aplaya');
    expect(riderArea({ addressLine: typed.line, barangayName: null })).toBe('Aplaya');
  });
});
