import { describe, expect, it } from 'vitest';
import { rankByRule, riderCandidates } from '../../components/delivery/ranking';

const c = (id: string, km: number, load: number, rating = 0) => ({ id, km, load, rating });
const ids = (list: { id: string }[]) => list.map((x) => x.id);

describe('rankByRule', () => {
  const list = [c('far-free', 3, 0, 5), c('near-busy', 1, 1, 4)];
  it('orders by the dispatch rule', () => {
    expect(ids(rankByRule(list, 'Nearest available'))).toEqual(['near-busy', 'far-free']);
    expect(ids(rankByRule(list, 'Lowest workload'))).toEqual(['far-free', 'near-busy']);
    expect(ids(rankByRule(list, 'Highest rating'))).toEqual(['far-free', 'near-busy']);
  });
});

describe('riderCandidates', () => {
  const rider = (id: string, status: 'online' | 'offline' | 'suspended', branchId = 'b1') => ({ id, status, branchId });
  const riders = [rider('off', 'offline'), rider('on', 'online'), rider('out', 'suspended'), rider('elsewhere', 'online', 'b2'), rider('full', 'online')];
  const orders = [
    { id: 'o1', riderId: 'full', status: 'ready' as const },
    { id: 'o2', riderId: 'full', status: 'out_for_delivery' as const },
    { id: 'o3', riderId: 'on', status: 'delivered' as const },
  ];

  it('leaves out suspended and other-branch riders, ranking online then offline then full', () => {
    const list = riderCandidates({ riders, orders, order: { id: 'new', branchId: 'b1', riderId: null }, rule: 'Lowest workload', max: 2 });
    expect(list.map((x) => [x.rider.id, x.load, x.full])).toEqual([['on', 0, false], ['off', 0, false], ['full', 2, true]]);
  });

  it('leaves out the rider already on the order', () => {
    const list = riderCandidates({ riders, orders, order: { id: 'o1', branchId: 'b1', riderId: 'full' }, rule: 'Lowest workload', max: 2 });
    expect(list.map((x) => x.rider.id)).toEqual(['on', 'off']);
  });
});
