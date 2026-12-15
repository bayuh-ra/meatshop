import type { AppState, CutFeeType, CutOption, OrderItem, Role, Setting, StaffUser } from '../types';

// Bump when the seed shape changes: browsers holding an older version reseed once.
// 32: demo records removed — only the demo login, roles, settings and platform switches remain.
export const STATE_VERSION = 32;

const iso = (d: Date) => d.toISOString();
const minsAgo = (m: number) => iso(new Date(Date.now() - m * 60_000));
const daysAgo = (d: number, hour = 10, min = 0) => {
  const x = new Date();
  x.setDate(x.getDate() - d);
  x.setHours(hour, min, 0, 0);
  return iso(x);
};

/** Order-item snapshot of a cut option (keeps the price rule and prep time it was ordered with). */
export function cutSnapshot(c: CutOption): NonNullable<OrderItem['cut']> {
  return { id: c.id, name: c.name, fee: c.feeType === 'free' ? 0 : c.fee, feeType: c.feeType, prepMins: c.prepMins || undefined };
}

/** Cut / preparation charge for one line.
 *  'kg': fee x the line's weight (weighed items) | 'piece': fee x qty (weighed lines have qty 1, so once per line)
 *  | 'free': 0 | no feeType (older data): flat fee per line. A per-kg fee on an item not sold by weight is charged x qty. */
export function cutCharge(cut: { fee: number; feeType?: CutFeeType } | undefined, soldByWeight: boolean, qty: number, kg?: number) {
  if (!cut || !cut.fee || cut.feeType === 'free') return 0;
  if (cut.feeType === 'kg' && soldByWeight) return Math.round(cut.fee * (kg ?? 1) * 100) / 100;
  if (cut.feeType === 'kg' || cut.feeType === 'piece') return cut.fee * qty;
  return cut.fee;
}

/** Extra prep minutes from the cuts chosen on an order: only the longest one counts (not summed). */
export function cutPrepMins(items: OrderItem[]) {
  return items.reduce((n, i) => Math.max(n, i.cut?.prepMins ?? 0), 0);
}

export function lineTotal(i: OrderItem) {
  if (i.pickStatus === 'removed' || i.pickStatus === 'out_of_stock') return 0;
  const price = i.substitute?.status === 'accepted' ? i.substitute.unitPrice : i.unitPrice;
  if (i.soldByWeight) {
    const kg = i.actualWeightKg ?? i.estWeightKg ?? 1;
    return Math.round((price * kg + cutCharge(i.cut, true, 1, kg)) * 100) / 100;
  }
  return price * i.qty + cutCharge(i.cut, false, i.qty);
}

const P = (k: string) => k; // permission helper for readability
export const PERMISSION_MODULES = [
  'orders',
  'catalog',
  'pricing',
  'inventory',
  'riders',
  'customers',
  'promotions',
  'support',
  'reports',
  'settings',
  'users',
] as const;
export const PERMISSION_ACTIONS = ['view', 'create', 'edit', 'delete', 'approve', 'export'] as const;
const all = PERMISSION_MODULES.flatMap((m) => PERMISSION_ACTIONS.map((a) => `${m}.${a}`));
const pick = (mods: string[], acts: string[]) => mods.flatMap((m) => acts.map((a) => P(`${m}.${a}`)));

// Phase 1 uses fixed roles: Admin and Cashier (riders log in to the Rider App). Custom roles are Phase 2.
const roles: Role[] = [
  {
    id: 'role-super',
    name: 'Super Admin',
    description: 'Everything: branches, catalog, prices, stock, riders, staff, settings, reports.',
    scopeType: 'all',
    protected: true,
    permissions: all,
  },
  {
    id: 'role-admin',
    name: 'Admin',
    description: 'Runs the branch: orders, products and prices, stock and receiving, riders, reports, refunds and approvals.',
    scopeType: 'branches',
    permissions: [
      ...pick(['orders', 'catalog', 'pricing', 'inventory', 'riders', 'customers'], ['view', 'create', 'edit', 'approve', 'export']),
      'reports.view',
      'reports.export',
      'settings.view',
      'users.view',
    ],
  },
  {
    id: 'role-cashier',
    name: 'Cashier',
    description:
      'Order desk: confirm orders, enter actual weights, butcher prep, mark ready, assign riders, pickup handover. No prices or settings.',
    scopeType: 'branches',
    permissions: ['orders.view', 'orders.create', 'orders.edit', 'customers.view', 'catalog.view', 'riders.view', 'inventory.view'],
  },
];

// Demo login only: the sidebar and page gates still read this until they move to the real session.
const staff: StaffUser[] = [
  {
    id: 'u-1',
    name: 'Hannah Admin',
    email: 'admin@jovannesmeatshop.ph',
    roleId: 'role-super',
    scope: { type: 'all', ids: [] },
    status: 'active',
    lastActive: minsAgo(8),
    twoFactor: true,
    passwordChangedAt: daysAgo(21, 9, 12),
    sessions: ['Windows laptop', 'iPhone'],
  },
];

const S = (s: Omit<Setting, 'city' | 'branch'> & Partial<Pick<Setting, 'city' | 'branch'>>): Setting => ({ city: {}, branch: {}, ...s });
const settings: Setting[] = [
  S({ key: 'autoConfirmPaid', label: 'Auto-confirm orders paid online', group: 'Order confirmation', type: 'boolean', global: true }),
  S({
    key: 'manualConfirmAll',
    label: 'Require manual confirmation for all orders',
    group: 'Order confirmation',
    type: 'boolean',
    global: false,
  }),
  S({ key: 'confirmTimeoutMins', label: 'Confirmation timeout', group: 'Order confirmation', type: 'number', unit: 'min', global: 10 }),
  S({
    key: 'timeoutAction',
    label: 'Timeout action',
    group: 'Order confirmation',
    type: 'select',
    options: ['Remind', 'Auto-cancel with notice', 'Alert manager'],
    global: 'Alert manager',
  }),
  S({ key: 'codLimit', label: 'Cash on delivery limit', group: 'Payments', type: 'number', unit: '₱', global: 5000 }),
  S({ key: 'gatewayFeePct', label: 'Gateway fee charged to shopper', group: 'Payments', type: 'number', unit: '%', global: 2 }),
  S({ key: 'refundApprovalAbove', label: 'Refund manager approval above', group: 'Payments', type: 'number', unit: '₱', global: 1000 }),
  S({
    key: 'refundApprover',
    label: 'Who approves refunds above the limit',
    group: 'Payments',
    type: 'select',
    options: ['Admin or higher', 'Super Admin only'],
    global: 'Admin or higher',
  }),
  S({ key: 'minOrder', label: 'Minimum order amount', group: 'Order rules', type: 'number', unit: '₱', global: 500 }),
  S({
    key: 'cancelWindowStatus',
    label: 'Shopper can cancel until',
    group: 'Order rules',
    type: 'select',
    options: ['Placed', 'Confirmed', 'Preparing'],
    global: 'Confirmed',
  }),
  S({ key: 'maxItems', label: 'Maximum items per order', group: 'Order rules', type: 'number', global: 60 }),
  S({ key: 'prepMinutes', label: 'Default preparation time', group: 'Fulfillment', type: 'number', unit: 'min', global: 25 }),
  S({ key: 'pickupHoldHours', label: 'Pickup hold time', group: 'Fulfillment', type: 'number', unit: 'hours', global: 3 }),
  S({
    key: 'noShowPolicy',
    label: 'Pickup no-show policy',
    group: 'Fulfillment',
    type: 'select',
    options: ['Cancel & restock', 'Cancel, restock & refund', 'Charge no-show fee'],
    global: 'Cancel, restock & refund',
  }),
  S({ key: 'pickupDiscountPct', label: 'Pickup discount', group: 'Fulfillment', type: 'number', unit: '%', global: 0 }),
  S({ key: 'smallBasketFee', label: 'Small-basket fee (under minimum)', group: 'Delivery fees', type: 'number', unit: '₱', global: 0 }),
  S({ key: 'peakSurcharge', label: 'Peak-hour surcharge (5–7 PM)', group: 'Delivery fees', type: 'number', unit: '₱', global: 0 }),
  S({ key: 'weatherSurcharge', label: 'Bad-weather surcharge', group: 'Delivery fees', type: 'number', unit: '₱', global: 0 }),
  S({ key: 'deliveryPaused', label: 'Delivery paused', group: 'Delivery fees', type: 'boolean', global: false }),
  S({ key: 'slotCapacity', label: 'Orders per delivery slot', group: 'Fulfillment', type: 'number', unit: 'orders', global: 8 }),
  S({ key: 'vatRate', label: 'VAT rate', group: 'Pricing & tax', type: 'number', unit: '%', global: 12 }),
  S({ key: 'pricesTaxInclusive', label: 'Show prices tax-inclusive', group: 'Pricing & tax', type: 'boolean', global: true }),
  S({
    key: 'priceApprovalPct',
    label: 'Price changes needing approval (up or down) above',
    group: 'Pricing & tax',
    type: 'number',
    unit: '%',
    global: 10,
  }),
  S({
    key: 'priceApprover',
    label: 'Who approves large price changes',
    group: 'Pricing & tax',
    type: 'select',
    options: ['Admin or higher', 'Super Admin only'],
    global: 'Admin or higher',
  }),
  S({
    key: 'rounding',
    label: 'Price rounding',
    group: 'Pricing & tax',
    type: 'select',
    options: ['None', 'Nearest 0.25', 'Nearest 0.50', 'Nearest 1.00'],
    global: 'Nearest 0.25',
  }),
  S({ key: 'safetyBuffer', label: 'Online safety buffer (units held back)', group: 'Inventory', type: 'number', unit: 'units', global: 2 }),
  S({ key: 'lowStockThreshold', label: 'Low-stock alert threshold', group: 'Inventory', type: 'number', unit: 'units', global: 8 }),
  S({
    key: 'adjustApprovalUnits',
    label: 'Manager approval for adjustments / count variances above',
    group: 'Inventory',
    type: 'number',
    unit: 'units',
    global: 5,
  }),
  S({
    key: 'adjustApprover',
    label: 'Who approves large stock adjustments',
    group: 'Inventory',
    type: 'select',
    options: ['Admin or higher', 'Super Admin only'],
    global: 'Admin or higher',
  }),
  S({
    key: 'receivingApprovalAbove',
    label: 'Direct Receiving manager approval above',
    group: 'Inventory',
    type: 'number',
    unit: '₱',
    global: 20000,
  }),
  S({
    key: 'dispatchRule',
    label: 'Rider suggestion order (manual assignment)',
    group: 'Riders',
    type: 'select',
    options: ['Nearest available', 'Lowest workload', 'Highest rating'],
    global: 'Nearest available',
  }),
  S({ key: 'maxActiveOrders', label: 'Max active orders per rider', group: 'Riders', type: 'number', global: 2 }),
  S({
    key: 'podMethod',
    label: 'Proof of delivery',
    group: 'Riders',
    type: 'select',
    options: ['Photo', 'PIN', 'Photo + PIN'],
    global: 'Photo',
  }),
  S({
    key: 'weightTolerancePct',
    label: 'Weight tolerance at packing (auto-apply within)',
    group: 'Meat & cold chain',
    type: 'number',
    unit: '%',
    global: 10,
  }),
  S({
    key: 'meatMaxDeliveryMins',
    label: 'Maximum delivery time for fresh/frozen orders',
    group: 'Meat & cold chain',
    type: 'number',
    unit: 'min',
    global: 60,
  }),
  S({
    key: 'insulatedBagRequired',
    label: 'Insulated bag required for meat orders',
    group: 'Meat & cold chain',
    type: 'boolean',
    global: true,
  }),
  S({ key: 'sessionHours', label: 'Staff session length', group: 'Security', type: 'number', unit: 'hours', global: 12 }),
  S({ key: 'admin2fa', label: 'Require 2FA for admin roles', group: 'Security', type: 'boolean', global: true }),
  S({ key: 'require2fa', label: 'Require 2FA for everyone', group: 'Security', type: 'boolean', global: false }),
];

/**
 * Prototype store starting state. All demo records (products, orders, customers, riders, stock, …) were
 * removed so only real data shows; screens stay empty until each module moves to the database.
 */
export function createSeed(): AppState {
  return {
    version: STATE_VERSION,
    seededAt: new Date().toISOString(),
    cities: [],
    branches: [],
    categories: [],
    products: [],
    priceLists: [],
    movements: [],
    suppliers: [],
    purchaseOrders: [],
    transfers: [],
    customers: [],
    orders: [],
    riders: [],
    zones: [],
    vouchers: [],
    conversations: [],
    roles,
    staff,
    settings,
    audit: [],
    remittances: [],
    notifications: [],
    banners: [],
    rejectReasons: [
      'Item(s) out of stock',
      'Outside delivery hours',
      'Address outside delivery zone',
      'Suspected fraud',
      'Branch overloaded',
      'Customer requested cancellation',
    ],
    cart: [],
    session: { staffUserId: 'u-1', branchId: '', shopperId: '', shopperSignedIn: false, riderId: '' },
    counters: { order: 1, po: 1, transfer: 1, receiving: 1 },
    cutOptions: [],
    receivings: [],
    catalogFiles: [],
    physicalCounts: [],
    platform: {
      signedIn: false,
      ownerName: 'LAP IT Owner',
      // Phase 1 (PHP 500,000) scope: everything listed under "Moved to Phase 2" starts OFF.
      modules: {
        walkin: { on: false, reason: 'Not part of the launch scope', changedAt: daysAgo(3) },
        endofday: { on: false, reason: 'Phase 2', changedAt: daysAgo(3) },
        purchasing: { on: false, reason: 'Stock comes in through Direct Receiving', changedAt: daysAgo(3) },
        pricing: { on: false, reason: 'Phase 2: one price per product at launch', changedAt: daysAgo(3) },
        inventory: { on: true },
        delivery: { on: true },
        customers: { on: true },
        promotions: { on: false, reason: 'Phase 2', changedAt: daysAgo(3) },
        support: { on: false, reason: 'Phase 2: branch phone number shown instead', changedAt: daysAgo(3) },
        reports: { on: true },
        branches: { on: false, reason: 'One branch at launch', changedAt: daysAgo(3) },
        content: { on: true },
        otp: { on: false, reason: 'No OTP at launch', changedAt: daysAgo(3) },
        refunds: { on: false, reason: 'Not in Phase 1 scope: refunds are done in the PayMongo dashboard', changedAt: daysAgo(3) },
        riderchat: { on: false, reason: 'Not in Phase 1 scope: riders call the customer', changedAt: daysAgo(3) },
      },
      limits: { cities: 1, branches: 1, staff: 10, riders: 30, products: 120, smsPerMonth: 500 },
      smsUsed: 0,
      forcedSignOut: [],
      blockedPermissions: [],
      log: [
        {
          id: 'pl-1',
          at: daysAgo(3),
          user: 'LAP IT Owner',
          action: 'Plan set up',
          detail: 'Phase 1 (PHP 500,000): 1 branch, Phase 2 modules switched off',
        },
      ],
    },
  };
}
