// Picking rules, what the order page offers for picking and printing, and what the paper says.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OrderView } from '../../app/(browse)/my-orders/_components/order-view';
import { ReceiptView } from '../../app/(browse)/my-orders/_components/receipt-view';
import OrderDetailPage from '../../app/internal/orders/[id]/page';
import { PrintView } from '../../app/internal/orders/[id]/_components/print-view';
import { pickChanges, printModes } from '../../lib/orders/picking';
import type { OrderRow, OrderStatus } from '../../hooks/use-orders';

const state = vi.hoisted(() => ({ data: undefined as unknown, permissions: [] as string[] }));

vi.mock('next/navigation', () => ({ useParams: () => ({ id: 'o1' }) }));
vi.mock('next/link', () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => createElement('a', { href }, children) }));
vi.mock('@/app/internal/_components/dashboard-layout', () => ({ DashboardLayout: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/components/rbac/identity', () => ({ useIdentity: () => ({ access: { permissions: state.permissions } }) }));
vi.mock('@/hooks/use-refunds', () => ({ useRefunds: () => ({ data: [] }), useCreateRefund: () => ({ mutate: vi.fn(), isPending: false }) }));
vi.mock('@/hooks/use-riders', () => ({ useRiders: () => ({ data: [] }) }));
vi.mock('@/hooks/use-orders', () => ({
  useOrder: () => ({ data: state.data }), useTransitionOrder: () => ({ mutate: vi.fn(), isPending: false }),
  useMyOrder: () => ({ data: state.data }), useCancelMyOrder: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock('@/hooks/use-pick-order', () => ({ usePickOrder: () => ({ mutate: vi.fn(), isPending: false }) }));

const line = (id: string, extra: Record<string, unknown> = {}) => ({
  id, productName: `Product ${id}`, sku: id, quantity: 1, soldByWeight: false, estWeightG: null, actualWeightG: null, unitPriceCents: 10000,
  lineSubtotalCents: 10000, cutFeeCents: 0, finalPriceCents: 10000, cutName: null, note: null, pickStatus: 'pending', ...extra,
});

function order(status: OrderStatus, items = [line('A'), line('B')]): OrderRow {
  return {
    id: 'o1', number: 'ORD-PICK-1', status, branchId: 'b1', channel: 'online', fulfillment: 'delivery', riderId: null,
    paymentMethod: 'cod', paymentStatus: 'unpaid', subtotalCents: 20000, cutFeesCents: 0, deliveryFeeCents: 0,
    storeDiscountCents: 0, specialDiscountCents: 0, totalCents: 20000, amountDueCents: 20000, refundedCents: 0,
    placedAt: '2026-01-05T03:00:00.000Z', completedAt: null, cancelledAt: null, cancelReason: null, coldChain: false, slot: 'ASAP',
    deliveryAddress: { line: '12 Rizal St', landmark: 'Blue gate' },
    customer: { firstName: 'Ana', lastName: 'Cruz', mobile: '0918 000 0000' }, branch: { name: 'Digos' }, orderItems: items, orderEvents: [],
  } as unknown as OrderRow;
}

const page = (status: OrderStatus) => {
  state.data = order(status);
  return renderToStaticMarkup(createElement(OrderDetailPage));
};

beforeEach(() => {
  state.permissions = ['orders:read', 'orders:update'];
});

describe('picking on the order page', () => {
  it('offers the panel only while the order is confirmed', () => {
    expect(page('confirmed')).toContain('Save picking');
    for (const status of ['placed', 'ready', 'out_for_delivery', 'delivered', 'cancelled'] as const) {
      expect(page(status)).not.toContain('Save picking');
    }
  });

  it('keeps the panel from staff who may only read, but still lets them print', () => {
    state.permissions = ['orders:read'];
    const html = page('confirmed');
    expect(html).not.toContain('Save picking');
    expect(html).toContain('Print pick list');
  });

  it('offers the pick list while picking and the packing slip until the order is finished', () => {
    expect(printModes('confirmed')).toEqual(['pick', 'pack']);
    for (const status of ['ready', 'out_for_delivery', 'failed_delivery'] as const) expect(printModes(status)).toEqual(['pack']);
    for (const status of ['placed', 'delivered', 'collected', 'cancelled'] as const) expect(printModes(status)).toEqual([]);
    expect(page('ready')).toContain('Print packing slip');
    expect(page('ready')).not.toContain('Print pick list');
    expect(page('delivered')).not.toContain('Print ');
  });
});

describe('what gets saved', () => {
  const items = [
    { id: 'a', pickStatus: 'pending' as const, actualWeightG: null },
    { id: 'b', pickStatus: 'picked' as const, actualWeightG: 480 },
  ];

  it('sends only the lines that changed, with the weight in grams', () => {
    expect(pickChanges(items, {})).toEqual({ changes: [], error: null });
    expect(pickChanges(items, { b: { pickStatus: 'picked', kg: '0.480' } }).changes).toEqual([]);
    expect(pickChanges(items, { a: { pickStatus: 'out_of_stock' }, b: { kg: '0.512' } }).changes).toEqual([
      { itemId: 'a', pickStatus: 'out_of_stock' },
      { itemId: 'b', pickStatus: 'picked', actualWeightG: 512 },
    ]);
  });

  it('refuses a weight that is not above zero', () => {
    for (const kg of ['0', '-1', 'abc']) expect(pickChanges(items, { a: { kg } }).error).toContain('Enter the weight');
  });
});

describe.each([
  ['order view', (id: string) => createElement(OrderView, { id, justPlaced: false })],
  ['receipt', (id: string) => createElement(ReceiptView, { id })],
])('the customer\'s %s', (_name, view) => {
  it('marks dropped lines unavailable so the list adds up to the total', () => {
    const items = [line('A', { pickStatus: 'picked' }), line('B', { pickStatus: 'out_of_stock' }), line('C', { pickStatus: 'removed' })];
    state.data = { ...order('ready', items), branch: { name: 'Digos', phone: '', address: null }, totalCents: 10000 };
    const html = renderToStaticMarkup(view('o1'));
    const row = (name: string) => [...html.matchAll(/<li[^>]*>.*?<\/li>/g)].map(([li]) => li).find((li) => li.includes(name))!;
    for (const name of ['Product B', 'Product C']) {
      expect(row(name)).toContain('Unavailable');
      expect(row(name)).toContain('line-through');
    }
    expect(row('Product A')).not.toContain('Unavailable');
    expect(row('Product A')).not.toContain('line-through');
  });
});

describe('printed slips', () => {
  const items = [
    line('A', { soldByWeight: true, estWeightG: 500, actualWeightG: 480, pickStatus: 'short', cutName: 'Sliced', note: 'Thin please' }),
    line('B', { pickStatus: 'out_of_stock' }),
    line('C', { pickStatus: 'removed' }),
  ];
  const print = (mode: 'pick' | 'pack') => renderToStaticMarkup(createElement(PrintView, { order: order('confirmed', items), mode }));

  it('puts every line, its cut, note and weights on the pick list', () => {
    const html = print('pick');
    for (const text of ['PICK LIST', 'ORD-PICK-1', 'Ana Cruz', '12 Rizal St', 'Blue gate', 'Product A', 'Product B', 'Out of stock', 'Sliced', 'Thin please', 'Est. 0.500 kg', 'Actual 0.480 kg']) {
      expect(html).toContain(text);
    }
  });

  it('leaves dropped lines off the packing slip', () => {
    const html = print('pack');
    expect(html).toContain('PACKING SLIP');
    expect(html).toContain('Product A');
    expect(html).not.toContain('Product B');
    expect(html).not.toContain('Product C');
  });
});
