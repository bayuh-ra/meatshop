import { describe, expect, it } from 'vitest';
import { expiredQty, onHand, stockStatus } from '../../services/inventory/stock';

describe('stockStatus', () => {
  it('in stock above the reorder point', () => {
    expect(stockStatus({ onHand: 5000, reorderPoint: 1000, expiredQty: 0 })).toEqual(['in_stock']);
  });

  it('low when on hand is at or below the reorder point and above 0', () => {
    expect(stockStatus({ onHand: 1000, reorderPoint: 1000, expiredQty: 0 })).toEqual(['low']);
    expect(stockStatus({ onHand: 1, reorderPoint: 1000, expiredQty: 0 })).toEqual(['low']);
  });

  it('out when on hand is 0, even with a reorder point of 0', () => {
    expect(stockStatus({ onHand: 0, reorderPoint: 1000, expiredQty: 0 })).toEqual(['out']);
    expect(stockStatus({ onHand: 0, reorderPoint: 0, expiredQty: 0 })).toEqual(['out']);
  });

  it('expired is added when there is expired quantity', () => {
    expect(stockStatus({ onHand: 0, reorderPoint: 0, expiredQty: 500 })).toEqual(['out', 'expired']);
    expect(stockStatus({ onHand: 5000, reorderPoint: 0, expiredQty: 1 })).toEqual(['in_stock', 'expired']);
  });
});

describe('onHand / expiredQty', () => {
  const today = '2026-12-15';
  const batches = [
    { quantity: 500, expiryDate: new Date('2026-12-14T00:00:00Z') }, // expired yesterday
    { quantity: 300, expiryDate: new Date('2026-12-15T00:00:00Z') }, // expires today: still on hand
    { quantity: 1000, expiryDate: '2026-12-22' },
    { quantity: 0, expiryDate: '2026-12-01' },
  ];

  it('counts only batches expiring today or later', () => {
    expect(onHand(batches, today)).toBe(1300);
  });

  it('expired quantity is the rest', () => {
    expect(expiredQty(batches, today)).toBe(500);
  });
});
