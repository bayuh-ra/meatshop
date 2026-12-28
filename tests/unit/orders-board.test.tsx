// The staff order board on real orders. No DOM library here: the screens are rendered to static HTML, and the
// card buttons are pressed by calling the handler the page hands them.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import OrdersPage from '../../app/internal/orders/page';
import { Sidebar } from '../../app/internal/_components/sidebar';
import { orderActions } from '../../lib/orders/actions';
import { boardColumns, runBoardAction } from '../../lib/orders/board';
import type { OrderRow, OrderStatus } from '../../hooks/use-orders';

const state = vi.hoisted(() => ({
  orders: [] as unknown[],
  permissions: ['orders:read', 'orders:update'] as string[],
  cards: [] as { number: string; keys: string[]; onAct: (key: string) => void }[],
  transition: vi.fn(),
  push: vi.fn(),
  useOrders: vi.fn(),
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
vi.mock('@/components/delivery/assign-rider-dialog', () => ({
  AssignRiderDialog: (p: { order: { id: string } }) => { state.assignDialog = p; return null; },
}));
vi.mock('@/app/internal/orders/_components/reason-dialog', () => ({
  ReasonDialog: (p: { to: string; number: string; onSubmit: (reason: string) => void }) => { state.reasonDialog = p; return null; },
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: state.push }), usePathname: () => '/internal/orders' }));
vi.mock('next/link', () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => createElement('a', { href }, children) }));
vi.mock('next/image', () => ({ default: () => null }));
vi.mock('@/app/internal/_components/dashboard-layout', () => ({ DashboardLayout: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/contexts/store', () => ({ useStore: () => ({ orders: [], conversations: [], session: { branchId: 'demo' } }), mutate: vi.fn() }));
vi.mock('@/components/rbac/identity', () => ({ useIdentity: () => ({ access: { permissions: state.permissions, isAllBranches: false } }) }));
vi.mock('@/hooks/use-riders', () => ({ useRiders: () => ({ data: [{ id: 'r1', name: 'Ben Rider', phone: '0917', status: 'online', branchId: 'b1' }] }) }));
vi.mock('@/hooks/use-orders', () => ({
  useOrders: (...args: unknown[]) => {
    state.useOrders(...args);
    return { data: state.orders, isLoading: false, isError: false };
  },
  useTransitionOrder: () => ({ mutate: state.transition, isPending: false }),
}));
vi.mock('@/app/internal/orders/_components/card-actions', () => ({
  CardActions: (p: { number: string; actions: { key: string; label: string }[]; onAct: (key: string) => void }) => {
    state.cards.push({ number: p.number, keys: p.actions.map((a) => a.key), onAct: p.onAct });
    return createElement('div', null, p.actions.map((a) => createElement('button', { key: a.key }, a.label)));
  },
}));

const now = new Date().toISOString();
const longAgo = '2026-01-05T03:00:00.000Z';

function order(number: string, status: OrderStatus, extra: Record<string, unknown> = {}): OrderRow {
  return {
    id: `id-${number}`, number, status, branchId: 'b1', channel: 'online', fulfillment: 'delivery', riderId: null,
    paymentMethod: 'cod', paymentStatus: 'unpaid', totalCents: 123450, amountDueCents: 123450, refundedCents: 0,
    placedAt: now, completedAt: null, cancelledAt: null, cancelReason: null, coldChain: false, slot: 'ASAP',
    customer: { firstName: 'Ana', lastName: number, mobile: '0918 000 0000' }, branch: { name: 'Digos' },
    orderItems: [{ quantity: 2, soldByWeight: false }, { quantity: 750, soldByWeight: true }], orderEvents: [],
    ...extra,
  } as unknown as OrderRow;
}

const all = () => [
  order('PLACED', 'placed'),
  order('CONFIRMED', 'confirmed'),
  order('READY', 'ready'),
  order('PICKUP', 'ready', { fulfillment: 'pickup' }),
  order('OUT', 'out_for_delivery', { riderId: 'r1' }),
  order('FAILED', 'failed_delivery', { riderId: 'r1' }),
  order('DELIVERED', 'delivered', { completedAt: now }),
  order('COLLECTED', 'collected', { fulfillment: 'pickup', completedAt: now }),
  order('CANCELLED', 'cancelled', { cancelledAt: now }),
  order('OLDDONE', 'delivered', { placedAt: longAgo, completedAt: longAgo }),
  order('OLDCANCEL', 'cancelled', { placedAt: longAgo, cancelledAt: longAgo }),
];

const render = () => {
  state.cursor = 0;
  state.cards = [];
  return renderToStaticMarkup(createElement(OrdersPage));
};
const card = (number: string) => state.cards.find((c) => c.number === number)!;

beforeEach(() => {
  state.orders = all();
  state.permissions = ['orders:read', 'orders:update'];
  state.cards = [];
  state.assignDialog = null;
  state.reasonDialog = null;
  state.keep = false;
  state.slots = [];
  state.transition.mockReset();
  state.push.mockReset();
  state.useOrders.mockReset();
});

describe('boardColumns', () => {
  it('groups real orders into the five columns, keeping only today in the done column', () => {
    const columns = boardColumns(all(), new Date());
    const numbers = Object.fromEntries(columns.map((c) => [c.key, c.orders.map((o) => o.number).sort()]));
    expect(numbers).toEqual({
      awaiting: ['PLACED'],
      preparing: ['CONFIRMED'],
      ready: ['PICKUP', 'READY'],
      out: ['FAILED', 'OUT'],
      done: ['CANCELLED', 'COLLECTED', 'DELIVERED'],
    });
  });

  it('counts "today" by the Manila date', () => {
    // 16:30 UTC on Jan 5 is 00:30 on Jan 6 in Manila.
    const rows = [order('LATE', 'delivered', { completedAt: '2026-01-05T16:30:00.000Z' })];
    const done = (at: string) => boardColumns(rows, new Date(at)).find((c) => c.key === 'done')!.orders.length;
    expect(done('2026-01-06T02:00:00.000Z')).toBe(1);
    expect(done('2026-01-05T02:00:00.000Z')).toBe(0);
  });
});

describe('runBoardAction', () => {
  const handlers = () => ({ transition: vi.fn(), openAssign: vi.fn(), openReason: vi.fn(), openCollect: vi.fn() });

  it('opens the order for its PIN instead of collecting from the board', () => {
    const h = handlers();
    const o = order('A', 'ready', { fulfillment: 'pickup' });
    runBoardAction(o, 'collected', h);
    expect(h.openCollect).toHaveBeenCalledWith(o);
    expect(h.transition).not.toHaveBeenCalled();
  });

  it.each(['confirm', 'ready', 'out_for_delivery', 'delivered'] as const)('sends %s to the transition', (key) => {
    const h = handlers();
    const o = order('A', 'placed');
    runBoardAction(o, key, h);
    expect(h.transition).toHaveBeenCalledWith(o, key);
    expect(h.openAssign).not.toHaveBeenCalled();
    expect(h.openReason).not.toHaveBeenCalled();
  });

  it('opens the rider picker for assign and asks for a reason before cancel or failed', () => {
    const h = handlers();
    const o = order('A', 'ready');
    runBoardAction(o, 'assign', h);
    runBoardAction(o, 'cancel', h);
    runBoardAction(o, 'failed', h);
    expect(h.openAssign).toHaveBeenCalledWith(o);
    expect(h.openReason.mock.calls).toEqual([[o, 'cancel'], [o, 'failed']]);
    expect(h.transition).not.toHaveBeenCalled();
  });
});

describe('order board page', () => {
  it('shows real orders with the customer name and the total from cents', () => {
    const html = render();
    expect(html).toContain('Ana PLACED');
    expect(html).toContain('₱1,234.50');
    expect(html).not.toContain('OLDDONE');
    for (const title of ['Awaiting confirmation', 'Preparing', 'Ready', 'Out for delivery', 'Completed today']) expect(html).toContain(title);
  });

  it('shows the Sales today total only to reports:read', () => {
    const without = render();
    expect(without).not.toContain('Sales today');
    expect(without).toContain('Ana PLACED');
    state.permissions = ['orders:read', 'reports:read'];
    expect(render()).toContain('Sales today');
  });

  it('offers each status its next moves', () => {
    render();
    expect(card('PLACED').keys).toEqual(['confirm', 'cancel']);
    expect(card('CONFIRMED').keys).toEqual(['ready', 'cancel']);
    expect(card('READY').keys).toEqual(['assign', 'out_for_delivery', 'cancel']);
    expect(card('OUT').keys).toEqual(['delivered', 'failed', 'cancel']);
    expect(card('PICKUP').keys).toEqual(['collected', 'cancel']);
    expect(card('FAILED').keys).toEqual(['assign', 'out_for_delivery', 'cancel']);
  });

  it.each([
    ['PLACED', 'confirm'],
    ['CONFIRMED', 'ready'],
    ['OUT', 'delivered'],
    ['FAILED', 'out_for_delivery'],
  ])('pressing the button on %s calls the transition mutation with %s', (number, to) => {
    render();
    card(number).onAct(to);
    expect(state.transition).toHaveBeenCalledWith({ id: `id-${number}`, to, reason: undefined }, expect.anything());
  });

  it('goes to the order page to verify the PIN of a pickup order', () => {
    render();
    card('PICKUP').onAct('collected');
    expect(state.push).toHaveBeenCalledWith('/internal/orders/id-PICKUP');
    expect(state.transition).not.toHaveBeenCalled();
  });

  it('opens the rider picker for the order whose assign button was pressed', () => {
    state.keep = true;
    render();
    expect(state.assignDialog).toBeNull();
    card('READY').onAct('assign');
    render();
    expect(state.assignDialog?.order.id).toBe('id-READY');
    expect(state.transition).not.toHaveBeenCalled();
  });

  it.each([
    ['PLACED', 'cancel'],
    ['PICKUP', 'cancel'],
    ['OUT', 'failed'],
  ])('asks why before moving %s with %s, then sends the reason', (number, to) => {
    state.keep = true;
    render();
    card(number).onAct(to);
    expect(state.transition).not.toHaveBeenCalled();
    render();
    expect(state.reasonDialog).toMatchObject({ to, number });
    state.reasonDialog!.onSubmit('x');
    expect(state.transition).toHaveBeenCalledTimes(1);
    expect(state.transition).toHaveBeenCalledWith({ id: `id-${number}`, to, reason: 'x' }, expect.anything());
  });

  it('gives no buttons to staff who may only read orders', () => {
    state.permissions = ['orders:read'];
    render();
    expect(state.cards).toEqual([]);
  });

  it('refuses staff without orders:read', () => {
    state.permissions = [];
    expect(render()).not.toContain('Ana PLACED');
  });
});

describe('card buttons', () => {
  const buttons = async (row: OrderRow, props: { placed?: boolean; blocked?: boolean; pending?: boolean } = {}) => {
    const { CardActions } = await vi.importActual<typeof import('../../app/internal/orders/_components/card-actions')>(
      '../../app/internal/orders/_components/card-actions',
    );
    const html = renderToStaticMarkup(createElement(CardActions, {
      number: row.number, actions: orderActions(row), placed: false, blocked: false, pending: false, onAct: vi.fn(), ...props,
    }));
    return [...html.matchAll(/<button([^>]*)>(.*?)<\/button>/g)].map(([, attrs, body]) => ({
      label: body.replace(/<svg.*?<\/svg>/g, ''),
      disabled: / disabled=""/.test(attrs),
      title: attrs.match(/ title="([^"]*)"/)?.[1],
    }));
  };

  it('calls cancelling a new order "Reject"', async () => {
    expect((await buttons(order('A', 'placed'), { placed: true })).map((b) => b.label)).toEqual(['Confirm', 'Reject']);
  });

  it('holds "Out for delivery" back until there is a rider, and says why', async () => {
    const [, out] = await buttons(order('A', 'ready'));
    expect(out).toEqual({ label: 'Out for delivery', disabled: true, title: 'Assign a rider first' });
  });

  it('holds "Mark ready" back until the pack check is ticked', async () => {
    const [ready, cancel] = await buttons(order('A', 'confirmed'), { blocked: true });
    expect(ready).toMatchObject({ label: 'Pack first, then mark ready', disabled: true });
    expect(cancel).toMatchObject({ label: 'Cancel', disabled: false });
  });

  it('disables every button while a move is being saved', async () => {
    expect((await buttons(order('A', 'out_for_delivery', { riderId: 'r1' }), { pending: true })).every((b) => b.disabled)).toBe(true);
  });
});

describe('sidebar pending badge', () => {
  const dot = 'bg-[#dc2626]';

  it('counts real placed orders', () => {
    state.orders = [order('PLACED', 'placed')];
    expect(renderToStaticMarkup(createElement(Sidebar))).toContain(dot);
    expect(state.useOrders).toHaveBeenCalledWith({ status: 'placed' }, undefined, expect.any(Number), true);
  });

  it('does not ask for orders when the role cannot read them', () => {
    state.permissions = [];
    state.orders = [];
    expect(renderToStaticMarkup(createElement(Sidebar))).not.toContain(dot);
    expect(state.useOrders).toHaveBeenCalledWith({ status: 'placed' }, undefined, expect.any(Number), false);
  });
});
