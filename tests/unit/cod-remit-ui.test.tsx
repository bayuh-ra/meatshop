// Riders page: COD figures need reports:read or cod:remit, and recording a remittance needs cod:remit.
import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import RidersPage from '../../app/internal/delivery/riders/page';
import { RidersManager } from '../../app/internal/delivery/riders/_components/riders-manager';

const state = vi.hoisted(() => ({ granted: [] as string[], overview: [] as unknown[] }));

// A static render never hydrates; read the client snapshot so ?tab=cod takes effect.
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useSyncExternalStore: (_subscribe: unknown, get: () => unknown) => get(),
}));
vi.mock('next/navigation', () => ({ redirect: () => { throw new Error('redirect'); } }));
vi.mock('@/lib/auth/session', () => ({ requireInternal: async () => ({ id: 'u1' }) }));
vi.mock('@/lib/rbac/can', () => ({ can: async (_actor: unknown, m: string, a: string) => state.granted.includes(`${m}:${a}`) }));
vi.mock('@/lib/rbac/branch', () => ({ branchWhere: () => ({}) }));
vi.mock('@/services/riders', () => ({ listRiders: async () => [] }));
vi.mock('@/services/delivery-zones', () => ({ listZoneBranches: async () => [] }));
vi.mock('@/app/internal/_components/dashboard-layout', () => ({ DashboardLayout: ({ children }: { children: ReactNode }) => children }));
vi.mock('@/app/internal/delivery/riders/_components/rider-form', () => ({ RiderForm: () => null }));
vi.mock('@/hooks/use-riders', () => ({
  useRiders: () => ({ data: [{ id: 'r1', name: 'Ben', status: 'online', phone: null }] }),
}));
vi.mock('@/hooks/use-cod', () => ({
  // Like the real hook: nothing is asked for, and nothing comes back, when disabled.
  useCodOverview: (enabled = true) => {
    state.overview.push(enabled);
    return { data: enabled ? { holders: [{ riderId: 'r1', heldCents: 29000, orderCount: 1, since: '2026-12-29T01:00:00Z' }], remittedToday: [], unrecorded: [] } : undefined };
  },
  usePayoutStatement: () => ({ data: undefined, isError: false }),
  useRiderCod: () => ({ data: [] }),
  useCreateCodRemittance: () => ({ mutate: () => {}, isPending: false }),
}));

const REFUSAL = 'You need the cod:remit permission to record remittances.';

/** The page's RidersManager, rendered on the tab named in ?tab=. */
async function codTab() {
  const page = (await RidersPage()) as ReactElement<{ children: ReactNode }>;
  const manager = page.props.children;
  if (!isValidElement<Parameters<typeof RidersManager>[0]>(manager)) throw new Error('No RidersManager');
  return renderToStaticMarkup(createElement(RidersManager, manager.props));
}

const openTab = (tab: string) => vi.stubGlobal('window', { location: { search: `?tab=${tab}` } });

beforeEach(() => {
  openTab('cod');
  state.overview = [];
});

describe('Riders → COD remittance', () => {
  it('does not let riders:update record cash without cod:remit', async () => {
    state.granted = ['riders:read', 'riders:update', 'reports:read'];
    expect(await codTab()).toContain(REFUSAL);
  });

  it('lets cod:remit record cash without riders:update', async () => {
    state.granted = ['riders:read', 'cod:remit'];
    const html = await codTab();
    expect(html).toContain('Record remittance');
    expect(html).not.toContain(REFUSAL);
  });

  it('has no COD tab, badge or request without reports:read or cod:remit', async () => {
    state.granted = ['riders:read'];
    const html = await codTab();
    expect(html).not.toContain('COD remittance');
    expect(html).not.toContain('holding COD');
    expect(html).not.toContain('290');
    expect(state.overview).not.toContain(true);
  });

  it('does not ask for cash figures from the payouts tab either', async () => {
    openTab('payouts');
    state.granted = ['riders:read', 'riders:update'];
    expect(await codTab()).toContain('Payout statements');
    expect(state.overview.length).toBeGreaterThan(1);
    expect(state.overview).not.toContain(true);
  });

  it('shows the COD tab to reports:read', async () => {
    state.granted = ['riders:read', 'reports:read'];
    expect(await codTab()).toContain('Cash to collect');
  });
});
