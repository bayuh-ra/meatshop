// Riders page: recording a COD remittance follows cod:remit, not riders:update.
import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import RidersPage from '../../app/internal/delivery/riders/page';
import { RidersManager } from '../../app/internal/delivery/riders/_components/riders-manager';

const state = vi.hoisted(() => ({ granted: [] as string[] }));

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
  useCodOverview: () => ({ data: { holders: [{ riderId: 'r1', heldCents: 29000, orderCount: 1, since: '2026-12-29T01:00:00Z' }], remittedToday: [], unrecorded: [] } }),
  useRiderCod: () => ({ data: [] }),
  useCreateCodRemittance: () => ({ mutate: () => {}, isPending: false }),
}));

const REFUSAL = 'You need the cod:remit permission to record remittances.';

/** The page's RidersManager, rendered on the COD tab. */
async function codTab() {
  const page = (await RidersPage()) as ReactElement<{ children: ReactNode }>;
  const manager = page.props.children;
  if (!isValidElement<Parameters<typeof RidersManager>[0]>(manager)) throw new Error('No RidersManager');
  return renderToStaticMarkup(createElement(RidersManager, manager.props));
}

beforeEach(() => vi.stubGlobal('window', { location: { search: '?tab=cod' } }));

describe('Riders → COD remittance', () => {
  it('does not let riders:update record cash without cod:remit', async () => {
    state.granted = ['riders:read', 'riders:update'];
    expect(await codTab()).toContain(REFUSAL);
  });

  it('lets cod:remit record cash without riders:update', async () => {
    state.granted = ['riders:read', 'cod:remit'];
    const html = await codTab();
    expect(html).toContain('Record remittance');
    expect(html).not.toContain(REFUSAL);
  });
});
