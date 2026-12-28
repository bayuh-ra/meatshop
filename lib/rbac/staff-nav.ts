// Who sees which page in the staff menu. Each rule repeats the check in that page's page.tsx, so keep the two
// the same. This only hides links: the page and its API are the real check.

export type StaffAccess = {
  /** Permission keys the role holds, e.g. "orders:read". */
  permissions: string[];
  isAllBranches: boolean;
};
type Rule = (access: StaffAccess) => boolean;

const has = (key: string): Rule => (a) => a.permissions.includes(key);

export const STAFF_PAGE_RULES: Record<string, Rule> = {
  '/internal/orders': has('orders:read'),
  '/internal/orders/new': has('orders:create'),
  '/internal/orders/end-of-day': has('reports:read'),
  '/internal/catalog/products': (a) => has('products:read')(a) || has('branch_products:read')(a),
  '/internal/catalog/pricing': has('branch_products:read'),
  '/internal/inventory': has('inventory:read'),
  '/internal/suppliers': has('suppliers:read'),
  '/internal/purchasing': has('inventory:read'),
  '/internal/delivery/dispatch': (a) => has('riders:read')(a) && has('orders:read')(a),
  '/internal/delivery/riders': has('riders:read'),
  '/internal/delivery/zones': has('delivery_zones:read'),
  '/internal/customers': (a) => a.isAllBranches && has('users:read')(a),
  '/internal/promotions': has('discounts:read'),
  '/internal/support': has('support:read'),
  '/internal/reports': has('reports:read'),
  '/internal/admin/branches': has('branches:read'),
  '/internal/admin/users': has('users:read'),
  '/internal/admin/settings': has('settings:read'),
  '/internal/admin/content': has('content:read'),
  '/internal/admin/audit': has('audit_logs:read'),
};

/** True when the menu should show this link. A staff page without a rule stays hidden. */
export function canOpenStaffPage(href: string, access: StaffAccess): boolean {
  if (!href.startsWith('/internal/') || href === '/internal/dashboard') return true;
  return STAFF_PAGE_RULES[href]?.(access) ?? false;
}
