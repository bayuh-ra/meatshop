// The End of Day page on real figures, rendered to static HTML with the data hooks faked.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import EndOfDayPage from '../../app/internal/orders/end-of-day/page';

const state = vi.hoisted(() => ({ permissions: [] as string[], isAllBranches: false }));

vi.mock('@/app/internal/_components/dashboard-layout', () => ({ DashboardLayout: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/app/internal/delivery/riders/_components/cod', () => ({
  CodTab: ({ canEdit }: { canEdit: boolean }) => createElement('div', null, canEdit ? 'COD panel: can record' : 'COD panel: view only'),
  pesos: (cents: number) => `₱${(cents / 100).toFixed(2)}`,
}));
vi.mock('@/components/rbac/identity', () => ({
  useIdentity: () => ({ name: 'Ana', access: { permissions: state.permissions, isAllBranches: state.isAllBranches } }),
}));
vi.mock('@/hooks/use-branches', () => ({ useBranches: () => ({ data: [{ id: 'b1', name: 'Digos' }] }) }));
vi.mock('@/hooks/use-riders', () => ({ useRiders: () => ({ data: [] }) }));
vi.mock('@/hooks/use-day-summary', () => ({
  useDaySummary: () => ({
    data: {
      ordersToday: 7, salesToday: 123450, codHeld: 58000, codRemitted: 29000, counterCash: 15000, refunds: 4000,
      countsByStatus: { delivered: 5, placed: 2 },
    },
    isError: false,
  }),
}));

const html = () => renderToStaticMarkup(createElement(EndOfDayPage));

beforeEach(() => {
  state.permissions = ['reports:read', 'orders:update', 'riders:read'];
  state.isAllBranches = false;
});

describe('End of Day page', () => {
  it('shows the figures from the summary', () => {
    const page = html();
    for (const text of ['₱1234.50', '₱580.00', '₱290.00', '₱150.00', '₱40.00', 'Delivered', 'Sign off', 'COD panel: view only']) {
      expect(page).toContain(text);
    }
  });

  it('lets only cod:remit record cash, and hides the panel without riders:read', () => {
    state.permissions = ['reports:read', 'riders:read', 'riders:update'];
    expect(html()).toContain('COD panel: view only');
    state.permissions = ['reports:read', 'riders:read', 'cod:remit'];
    expect(html()).toContain('COD panel: can record');
    state.permissions = ['reports:read'];
    expect(html()).not.toContain('COD panel');
  });

  it('asks an all-branches login to choose a branch before closing a day', () => {
    state.isAllBranches = true;
    const page = html();
    expect(page).toContain('Choose a branch');
    expect(page).not.toContain('Lock day');
  });

  it('shows nothing with orders:read but no reports:read', () => {
    state.permissions = ['orders:read', 'orders:update', 'riders:read'];
    expect(html()).not.toContain('₱1234.50');
  });
});
