// The staff order detail page on a real order. No DOM library here: the page is rendered to static HTML, and the
// lifecycle buttons are pressed by calling the handler the page hands them.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import OrderDetailPage from '../../app/internal/orders/[id]/page';
import { ApiError } from '../../lib/api-client';
import type { OrderRow, OrderStatus } from '../../hooks/use-orders';

const state = vi.hoisted(() => ({
  query: {} as { data?: unknown; error?: unknown },
  permissions: [] as string[],
  riders: [] as unknown[],
  buttons: [] as { keys: string[]; blocked: boolean; onAct: (key: string) => void }[],
  transition: vi.fn(),
  useOrder: vi.fn(),
  assignDialog: null as null | { order: { id: string } },
  reasonDialog: null as null | { to: string; number: string; onSubmit: (reason: string) => void },
  // A static render forgets state. With `keep` set, useState values last until the next render, so a test can
  // press a button, render again and see the dialog it opened.
  keep: false,
  slots: [] as unknown[],
  cursor: 0,
}));

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  const useState = (initial: unknown) => {
    if (!state.keep) return actual.useState(initial);
    const at = state.cursor++;
    if (at >= state.slots.length) state.slots[at] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
    return [state.slots[at], (next: unknown) => { state.slots[at] = typeof next === 'function' ? (next as (v: unknown) => unknown)(state.slots[at]) : next; }];
  };
  return { ...actual, useState };
});
vi.mock('next/navigation', () => ({ useParams: () => ({ id: 'o1' }) }));
vi.mock('next/link', () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => createElement('a', { href }, children) }));
vi.mock('@/app/internal/_components/dashboard-layout', () => ({ DashboardLayout: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/components/rbac/identity', () => ({ useIdentity: () => ({ access: { permissions: state.permissions } }) }));
vi.mock('@/hooks/use-pick-order', () => ({ usePickOrder: () => ({ mutate: vi.fn(), isPending: false }) }));
vi.mock('@/hooks/use-refunds', () => ({ useRefunds: () => ({ data: [] }), useCreateRefund: () => ({ mutate: vi.fn(), isPending: false }) }));
vi.mock('@/hooks/use-collect-order', () => ({ useCollectOrder: () => ({ mutate: vi.fn(), isPending: false }) }));
vi.mock('@/hooks/use-riders', () => ({ useRiders: () => ({ data: state.riders }) }));
vi.mock('@/hooks/use-orders', () => ({
  useOrder: (...args: unknown[]) => {
    state.useOrder(...args);
    return state.query;
  },
  useTransitionOrder: () => ({ mutate: state.transition, isPending: false }),
}));
vi.mock('@/components/delivery/assign-rider-dialog', () => ({
  AssignRiderDialog: (p: { order: { id: string } }) => { state.assignDialog = p; return null; },
}));
vi.mock('@/app/internal/orders/_components/reason-dialog', () => ({
  ReasonDialog: (p: { to: string; number: string; onSubmit: (reason: string) => void }) => { state.reasonDialog = p; return null; },
}));
vi.mock('@/app/internal/orders/[id]/_components/stage-actions', () => ({
  StageActions: (p: { actions: { key: string }[]; blocked?: boolean; onAct: (key: string) => void }) => {
    state.buttons.push({ keys: p.actions.map((a) => a.key), blocked: !!p.blocked, onAct: p.onAct });
    return null;
  },
}));

const RIDER = { id: 'r1', name: 'Ben Rider', phone: '0917 111 2222', status: 'online', branchId: 'b1', vehicle: 'motorcycle', plateNo: 'ABC 123' };
const at = (minute: number) => `2026-01-05T03:${String(minute).padStart(2, '0')}:00.000Z`;
const event = (toStatus: OrderStatus, minute: number, note: string | null = null) =>
  ({ id: `e${minute}`, type: 'status_change', fromStatus: null, toStatus, note, userId: 'u1', createdAt: at(minute) });

function order(status: OrderStatus, extra: Record<string, unknown> = {}): OrderRow {
  return {
    id: 'o1', number: 'ORD-TEST-1', status, branchId: 'b1', channel: 'online', fulfillment: 'delivery', riderId: null,
    paymentMethod: 'cod', paymentStatus: 'unpaid', subtotalCents: 45000, cutFeesCents: 1500, deliveryFeeCents: 4900,
    storeDiscountCents: 0, specialDiscountCents: 0, totalCents: 51400, amountDueCents: 51400, refundedCents: 0,
    placedAt: at(0), completedAt: null, cancelledAt: null, cancelReason: null, coldChain: false, slot: 'ASAP', pickupPin: '482913',
    deliveryAddress: { label: 'Home', line: '12 Rizal St, Digos City', landmark: 'Blue gate' },
    customer: { firstName: 'Ana', lastName: 'Cruz', mobile: '0918 000 0000' }, branch: { name: 'Digos' },
    orderItems: [{ id: 'i1', productName: 'Pork belly', sku: 'PB-1', quantity: 2, soldByWeight: true, estWeightG: 1500, actualWeightG: null, unitPriceCents: 30000, lineSubtotalCents: 45000, cutFeeCents: 1500, finalPriceCents: 46500, cutName: 'Sliced', note: 'Thin please' }],
    orderEvents: [event('placed', 1)],
    ...extra,
  } as unknown as OrderRow;
}

const render = () => {
  state.cursor = 0;
  state.buttons = [];
  return renderToStaticMarkup(createElement(OrderDetailPage));
};
const show = (row: OrderRow) => { state.query = { data: row }; return render(); };
const keys = () => state.buttons.flatMap((b) => b.keys);
const press = (key: string) => state.buttons.find((b) => b.keys.includes(key))!.onAct(key);
const timeline = (html: string) => html.slice(html.indexOf('>Timeline<'));

beforeEach(() => {
  state.query = {};
  state.permissions = ['orders:read', 'orders:update'];
  state.riders = [RIDER];
  state.assignDialog = null;
  state.reasonDialog = null;
  state.keep = false;
  state.slots = [];
  state.transition.mockReset();
  state.useOrder.mockReset();
});

describe('order detail page', () => {
  it('shows the real order: customer, items, totals and address', () => {
    const html = show(order('placed'));
    for (const text of ['ORD-TEST-1', 'Ana Cruz', '0918 000 0000', 'Pork belly', 'Sliced', 'Thin please', '1.50 kg', '₱465.00', '₱49.00', '₱514.00', '12 Rizal St, Digos City', 'Blue gate']) {
      expect(html).toContain(text);
    }
    expect(state.useOrder).toHaveBeenCalledWith('o1', expect.any(Number));
  });

  it('builds the timeline from the order events, oldest first, with their notes', () => {
    const html = timeline(show(order('failed_delivery', {
      riderId: 'r1',
      orderEvents: [
        event('placed', 1), event('confirmed', 2), event('ready', 3),
        { id: 'e4', type: 'rider', fromStatus: null, toStatus: null, note: 'Rider assigned: Ben Rider (ABC 123)', userId: 'u1', createdAt: at(4) },
        event('out_for_delivery', 5), event('failed_delivery', 6, 'Nobody home'),
      ],
    })));
    const titles = ['Placed in the app', '>Confirmed<', 'Ready for dispatch', 'Rider assigned: Ben Rider (ABC 123)', '>Out for delivery<', '>Delivery failed<', 'Nobody home'];
    const positions = titles.map((t) => html.indexOf(t));
    expect(positions).not.toContain(-1);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  it('shows only what has happened, plus the steps still to come', () => {
    const html = timeline(show(order('confirmed', { fulfillment: 'pickup', orderEvents: [event('placed', 1), event('confirmed', 2)] })));
    expect(html).toContain('Ready for pickup');
    expect(html).toContain('>Collected<');
    expect(html).not.toContain('Out for delivery');
  });

  it('adds no upcoming steps to a finished order', () => {
    const html = timeline(show(order('cancelled', { cancelReason: 'Changed mind', orderEvents: [event('placed', 1), event('cancelled', 2, 'Changed mind')] })));
    expect(html).toContain('Changed mind');
    expect(html).not.toContain('>Delivered<');
  });

  it.each([
    ['placed', {}, ['confirm', 'cancel']],
    ['confirmed', {}, ['ready', 'cancel']],
    ['ready', {}, ['assign', 'out_for_delivery', 'cancel']],
    ['ready', { riderId: 'r1' }, ['out_for_delivery', 'cancel']],
    ['out_for_delivery', { riderId: 'r1' }, ['delivered', 'failed', 'cancel']],
    ['failed_delivery', { riderId: 'r1' }, ['assign', 'out_for_delivery', 'cancel']],
    ['ready', { fulfillment: 'pickup' }, ['cancel']],
    ['delivered', {}, []],
    ['collected', { fulfillment: 'pickup' }, []],
    ['cancelled', {}, []],
  ] as [OrderStatus, Record<string, unknown>, string[]][])('offers %s %o the right moves', (status, extra, expected) => {
    show(order(status, extra));
    expect(keys().sort()).toEqual([...expected].sort());
  });

  it('hands a ready pickup order over with a PIN, saying what cash to take', () => {
    const html = show(order('ready', { fulfillment: 'pickup', paymentMethod: 'pay_at_pickup' }));
    expect(html).toContain('Pickup PIN');
    expect(html).toContain('Take <b>₱514.00</b> in cash');
    // The counter has to hear the PIN from the customer.
    expect(html).not.toContain('482913');
  });

  it('asks for no cash at hand-over of an order already paid', () => {
    const html = show(order('ready', { fulfillment: 'pickup', paymentStatus: 'paid' }));
    expect(html).toContain('Pickup PIN');
    expect(html).not.toContain('in cash');
  });

  it.each([
    ['ready', {}, ['orders:read', 'orders:update']],
    ['confirmed', { fulfillment: 'pickup' }, ['orders:read', 'orders:update']],
    ['collected', { fulfillment: 'pickup' }, ['orders:read', 'orders:update']],
    ['ready', { fulfillment: 'pickup' }, ['orders:read']],
  ] as [OrderStatus, Record<string, unknown>, string[]][])('shows no PIN entry on a %s order %o for %o', (status, extra, permissions) => {
    state.permissions = permissions;
    expect(show(order(status, extra))).not.toContain('Pickup PIN');
  });

  it('offers another rider when the assigned one can no longer deliver', () => {
    state.riders = [{ ...RIDER, status: 'suspended' }];
    const html = show(order('ready', { riderId: 'r1' }));
    expect(keys()).toContain('assign');
    expect(html).toContain('can no longer deliver');
  });

  it('does not ask for money again on a delivered cash order', () => {
    const html = show(order('delivered', { riderId: 'r1' }));
    expect(html).not.toMatch(/collects|to collect/i);
    expect(html).toContain('Cash collected by rider — awaiting remittance');
  });

  it('does not ask for money again on a collected pickup order', () => {
    const html = show(order('collected', { fulfillment: 'pickup', paymentMethod: 'pay_at_pickup' }));
    expect(html).not.toMatch(/collects|to collect/i);
    expect(html).not.toContain('awaiting remittance');
  });

  it('says what is still to be collected while the order is open', () => {
    expect(show(order('out_for_delivery', { riderId: 'r1' }))).toContain('The rider collects <b>₱514.00</b>');
    expect(show(order('ready', { fulfillment: 'pickup', paymentMethod: 'pay_at_pickup' }))).toContain('To collect: <b>₱514.00</b>');
  });

  it('shows the assigned rider with a way to call them', () => {
    const html = show(order('out_for_delivery', { riderId: 'r1' }));
    expect(html).toContain('Ben Rider');
    expect(html).toContain('ABC 123');
    expect(html).toContain('href="tel:09171112222"');
  });

  it.each([
    ['placed', {}, 'confirm'],
    ['confirmed', {}, 'ready'],
    ['out_for_delivery', { riderId: 'r1' }, 'delivered'],
    ['ready', { riderId: 'r1' }, 'out_for_delivery'],
  ] as [OrderStatus, Record<string, unknown>, string][])('pressing a button on a %s order %o sends %s', (status, extra, to) => {
    show(order(status, extra));
    press(to);
    expect(state.transition).toHaveBeenCalledWith({ id: 'o1', to, reason: undefined }, expect.anything());
  });

  it('opens the rider picker for assign', () => {
    state.keep = true;
    show(order('ready'));
    expect(state.assignDialog).toBeNull();
    press('assign');
    render();
    expect(state.assignDialog?.order.id).toBe('o1');
    expect(state.transition).not.toHaveBeenCalled();
  });

  it.each([
    ['placed', {}, 'cancel'],
    ['out_for_delivery', { riderId: 'r1' }, 'failed'],
  ] as [OrderStatus, Record<string, unknown>, string][])('asks why before moving a %s order %o with %s', (status, extra, to) => {
    state.keep = true;
    show(order(status, extra));
    press(to);
    expect(state.transition).not.toHaveBeenCalled();
    render();
    expect(state.reasonDialog).toMatchObject({ to, number: 'ORD-TEST-1' });
    state.reasonDialog!.onSubmit('x');
    expect(state.transition).toHaveBeenCalledWith({ id: 'o1', to, reason: 'x' }, expect.anything());
  });

  it('holds "Mark ready" until a cold-chain order is packed', () => {
    const html = show(order('confirmed', { coldChain: true }));
    expect(html).toContain('Packed in insulated bag with ice packs');
    expect(state.buttons.find((b) => b.keys.includes('ready'))!.blocked).toBe(true);
    show(order('confirmed'));
    expect(state.buttons.find((b) => b.keys.includes('ready'))!.blocked).toBe(false);
  });

  it('gives no buttons to staff who may only read orders', () => {
    state.permissions = ['orders:read'];
    // A new order has its buttons on the banner, a confirmed one also has "Cancel order" in the header.
    for (const status of ['placed', 'confirmed'] as const) {
      expect(show(order(status))).toContain('Ana Cruz');
      expect(state.buttons).toEqual([]);
    }
  });

  it('refuses staff without orders:read and does not ask for the order', () => {
    state.permissions = [];
    expect(show(order('placed'))).not.toContain('Ana Cruz');
    expect(state.useOrder).toHaveBeenCalledWith('', expect.any(Number));
  });

  it('says loading, not found or could not load', () => {
    expect(render()).toContain('Loading order');
    state.query = { error: new ApiError(404, 'NOT_FOUND') };
    expect(render()).toContain('Order not found');
    state.query = { error: new ApiError(0, 'NETWORK') };
    expect(render()).toContain('Could not load this order');
  });
});

describe('refund panel', () => {
  const panel = 'aria-label="What to refund"';

  it('is offered on a delivered or collected order to staff who may update orders', () => {
    for (const status of ['delivered', 'collected'] as const) {
      const html = show(order(status, { refundedCents: 1400 }));
      expect(html).toContain(panel);
      expect(html).toContain('₱14.00 of ₱514.00 refunded');
    }
  });

  it('offers no more cash than was due when the wallet paid part', () => {
    expect(show(order('delivered', { amountDueCents: 41400 }))).toContain('₱0.00 of ₱414.00 refunded');
  });

  it('is hidden without orders:update', () => {
    state.permissions = ['orders:read'];
    const html = show(order('delivered'));
    expect(html).toContain('ORD-TEST-1');
    expect(html).not.toContain(panel);
  });

  it('is hidden while the order is still open, or cancelled without payment', () => {
    for (const status of ['placed', 'confirmed', 'ready', 'out_for_delivery', 'failed_delivery', 'cancelled'] as const) {
      expect(show(order(status)), status).not.toContain(panel);
    }
    expect(show(order('cancelled', { paymentStatus: 'paid' }))).toContain(panel);
  });
});

describe('stage buttons', () => {
  it('disables what cannot be pressed and says why', async () => {
    const { StageActions } = await vi.importActual<typeof import('../../app/internal/orders/[id]/_components/stage-actions')>(
      '../../app/internal/orders/[id]/_components/stage-actions',
    );
    const html = renderToStaticMarkup(createElement(StageActions, {
      actions: [{ key: 'ready', label: 'Mark ready' }, { key: 'cancel', label: 'Cancel', danger: true }],
      placed: false, blocked: true, pending: false, onAct: vi.fn(),
    }));
    const buttons = [...html.matchAll(/<button([^>]*)>(.*?)<\/button>/g)].map(([, attrs, body]) => [body.replace(/<svg.*?<\/svg>/g, ''), / disabled=""/.test(attrs)]);
    expect(buttons).toEqual([['Pack first, then mark ready', true], ['Cancel order', false]]);
  });
});
