import { describe, expect, it } from 'vitest';
import { canOpenStaffPage, STAFF_PAGE_RULES } from '../../lib/rbac/staff-nav';
import { ACTIONS, DEFAULT_ROLES, expandGrants, MODULES } from '../../prisma/seed-data';

/** The menu pages a seeded role gets, without the /internal prefix. */
function menuOf(roleName: string): string[] {
  const role = DEFAULT_ROLES.find((r) => r.name === roleName)!;
  const access = {
    permissions: expandGrants(role.grants, MODULES, ACTIONS).map(([m, a]) => `${m}:${a}`),
    isAllBranches: role.scope === 'all_branches',
  };
  return Object.keys(STAFF_PAGE_RULES).filter((href) => canOpenStaffPage(href, access)).map((h) => h.replace('/internal/', ''));
}

describe('staff menu', () => {
  it('gives an Admin every page', () => {
    expect(menuOf('Admin')).toHaveLength(Object.keys(STAFF_PAGE_RULES).length);
  });
  it('gives Order Desk only its own pages', () => {
    expect(menuOf('Order Desk')).toEqual(['orders', 'catalog/products', 'catalog/pricing', 'inventory', 'purchasing', 'delivery/dispatch', 'delivery/riders']);
  });
  it('gives Butcher / Packer only orders', () => {
    expect(menuOf('Butcher / Packer')).toEqual(['orders']);
  });
  it('hides Audit Log, Settings and Customers from a Branch Manager', () => {
    const menu = menuOf('Branch Manager');
    expect(menu).toEqual(expect.arrayContaining(['orders', 'suppliers', 'reports', 'promotions', 'admin/users']));
    for (const page of ['admin/audit', 'admin/settings', 'admin/branches', 'customers', 'orders/new']) expect(menu).not.toContain(page);
  });
  it('shows End of Day for reports:read, not for orders:read', () => {
    const open = (...permissions: string[]) => canOpenStaffPage('/internal/orders/end-of-day', { permissions, isAllBranches: false });
    expect(open('orders:read')).toBe(false);
    expect(open('reports:read')).toBe(true);
    expect(menuOf('Branch Manager')).toContain('orders/end-of-day');
  });
  it('needs both riders and orders for the dispatch map', () => {
    expect(canOpenStaffPage('/internal/delivery/dispatch', { permissions: ['riders:read'], isAllBranches: false })).toBe(false);
  });
  it('opens Products with either product permission', () => {
    expect(canOpenStaffPage('/internal/catalog/products', { permissions: ['branch_products:read'], isAllBranches: false })).toBe(true);
    expect(canOpenStaffPage('/internal/catalog/products', { permissions: ['products:read'], isAllBranches: false })).toBe(true);
  });
  it('always shows the dashboard, and hides staff pages that have no rule', () => {
    const none = { permissions: [], isAllBranches: false };
    expect(canOpenStaffPage('/internal/dashboard', none)).toBe(true);
    expect(canOpenStaffPage('/internal/orders', none)).toBe(false);
    expect(canOpenStaffPage('/internal/brand-new-page', none)).toBe(false);
  });
});
