// Shop settings: the editable definitions and per-type validation.
//
// Values live in the `settings` table: a global row has branchId null, a per-branch
// override has branchId set (unique on [key, branchId]). The effective value for a
// branch is its override, else the global row, else the definition's `default`.
//
// `receivingApprovalAbove` is `managed`: its amount is stored and changed through
// services/inventory/approval-limit (its own endpoint and cents format), not through
// the generic settings service. It stays in the list so it shows in its group.
import { z } from 'zod';

export type SettingValue = string | number | boolean;

export type SettingGroup =
  | 'Order confirmation'
  | 'Order rules'
  | 'Fulfillment'
  | 'Delivery fees'
  | 'Payments'
  | 'Pricing & tax'
  | 'Inventory'
  | 'Riders'
  | 'Support'
  | 'Feature flags'
  | 'Meat & cold chain'
  | 'Security';

export interface SettingDef {
  key: string;
  label: string;
  group: SettingGroup;
  type: 'boolean' | 'number' | 'text' | 'select';
  options?: string[];
  unit?: string;
  default: SettingValue;
  /** Stored and changed through its own endpoint, not the generic settings service. */
  managed?: boolean;
}

const D = (d: SettingDef): SettingDef => d;

export const SETTING_DEFS: SettingDef[] = [
  D({ key: 'autoConfirmPaid', label: 'Auto-confirm orders paid online', group: 'Order confirmation', type: 'boolean', default: true }),
  D({ key: 'manualConfirmAll', label: 'Require manual confirmation for all orders', group: 'Order confirmation', type: 'boolean', default: false }),
  D({ key: 'confirmTimeoutMins', label: 'Confirmation timeout', group: 'Order confirmation', type: 'number', unit: 'min', default: 10 }),
  D({ key: 'timeoutAction', label: 'Timeout action', group: 'Order confirmation', type: 'select', options: ['Remind', 'Auto-cancel with notice', 'Alert manager'], default: 'Alert manager' }),
  D({ key: 'codLimit', label: 'Cash on delivery limit', group: 'Payments', type: 'number', unit: '₱', default: 5000 }),
  D({ key: 'gatewayFeePct', label: 'Gateway fee charged to shopper', group: 'Payments', type: 'number', unit: '%', default: 2 }),
  D({ key: 'refundApprovalAbove', label: 'Refund manager approval above', group: 'Payments', type: 'number', unit: '₱', default: 1000 }),
  D({ key: 'refundApprover', label: 'Who approves refunds above the limit', group: 'Payments', type: 'select', options: ['Admin or higher', 'Super Admin only'], default: 'Admin or higher' }),
  D({ key: 'minOrder', label: 'Minimum order amount', group: 'Order rules', type: 'number', unit: '₱', default: 500 }),
  D({ key: 'cancelWindowStatus', label: 'Shopper can cancel until', group: 'Order rules', type: 'select', options: ['Placed', 'Confirmed', 'Preparing'], default: 'Confirmed' }),
  D({ key: 'maxItems', label: 'Maximum items per order', group: 'Order rules', type: 'number', default: 60 }),
  D({ key: 'prepMinutes', label: 'Default preparation time', group: 'Fulfillment', type: 'number', unit: 'min', default: 25 }),
  D({ key: 'pickupHoldHours', label: 'Pickup hold time', group: 'Fulfillment', type: 'number', unit: 'hours', default: 3 }),
  D({ key: 'noShowPolicy', label: 'Pickup no-show policy', group: 'Fulfillment', type: 'select', options: ['Cancel & restock', 'Cancel, restock & refund', 'Charge no-show fee'], default: 'Cancel, restock & refund' }),
  D({ key: 'pickupDiscountPct', label: 'Pickup discount', group: 'Fulfillment', type: 'number', unit: '%', default: 0 }),
  D({ key: 'smallBasketFee', label: 'Small-basket fee (under minimum)', group: 'Delivery fees', type: 'number', unit: '₱', default: 0 }),
  D({ key: 'peakSurcharge', label: 'Peak-hour surcharge (5–7 PM)', group: 'Delivery fees', type: 'number', unit: '₱', default: 0 }),
  D({ key: 'weatherSurcharge', label: 'Bad-weather surcharge', group: 'Delivery fees', type: 'number', unit: '₱', default: 0 }),
  D({ key: 'deliveryPaused', label: 'Delivery paused', group: 'Delivery fees', type: 'boolean', default: false }),
  D({ key: 'slotCapacity', label: 'Orders per delivery slot', group: 'Fulfillment', type: 'number', unit: 'orders', default: 8 }),
  D({ key: 'vatRate', label: 'VAT rate', group: 'Pricing & tax', type: 'number', unit: '%', default: 12 }),
  D({ key: 'pricesTaxInclusive', label: 'Show prices tax-inclusive', group: 'Pricing & tax', type: 'boolean', default: true }),
  D({ key: 'priceApprovalPct', label: 'Price changes needing approval (up or down) above', group: 'Pricing & tax', type: 'number', unit: '%', default: 10 }),
  D({ key: 'priceApprover', label: 'Who approves large price changes', group: 'Pricing & tax', type: 'select', options: ['Admin or higher', 'Super Admin only'], default: 'Admin or higher' }),
  D({ key: 'rounding', label: 'Price rounding', group: 'Pricing & tax', type: 'select', options: ['None', 'Nearest 0.25', 'Nearest 0.50', 'Nearest 1.00'], default: 'Nearest 0.25' }),
  D({ key: 'safetyBuffer', label: 'Online safety buffer (units held back)', group: 'Inventory', type: 'number', unit: 'units', default: 2 }),
  D({ key: 'lowStockThreshold', label: 'Low-stock alert threshold', group: 'Inventory', type: 'number', unit: 'units', default: 8 }),
  D({ key: 'adjustApprovalUnits', label: 'Manager approval for adjustments / count variances above', group: 'Inventory', type: 'number', unit: 'units', default: 5 }),
  D({ key: 'adjustApprover', label: 'Who approves large stock adjustments', group: 'Inventory', type: 'select', options: ['Admin or higher', 'Super Admin only'], default: 'Admin or higher' }),
  D({ key: 'receivingApprovalAbove', label: 'Direct Receiving manager approval above', group: 'Inventory', type: 'number', unit: '₱', default: 20000, managed: true }),
  D({ key: 'dispatchRule', label: 'Rider suggestion order (manual assignment)', group: 'Riders', type: 'select', options: ['Nearest available', 'Lowest workload', 'Highest rating'], default: 'Nearest available' }),
  D({ key: 'maxActiveOrders', label: 'Max active orders per rider', group: 'Riders', type: 'number', default: 2 }),
  D({ key: 'podMethod', label: 'Proof of delivery', group: 'Riders', type: 'select', options: ['Photo', 'PIN', 'Photo + PIN'], default: 'Photo' }),
  D({ key: 'weightTolerancePct', label: 'Weight tolerance at packing (auto-apply within)', group: 'Meat & cold chain', type: 'number', unit: '%', default: 10 }),
  D({ key: 'meatMaxDeliveryMins', label: 'Maximum delivery time for fresh/frozen orders', group: 'Meat & cold chain', type: 'number', unit: 'min', default: 60 }),
  D({ key: 'insulatedBagRequired', label: 'Insulated bag required for meat orders', group: 'Meat & cold chain', type: 'boolean', default: true }),
  D({ key: 'sessionHours', label: 'Staff session length', group: 'Security', type: 'number', unit: 'hours', default: 12 }),
  D({ key: 'admin2fa', label: 'Require 2FA for admin roles', group: 'Security', type: 'boolean', default: true }),
  D({ key: 'require2fa', label: 'Require 2FA for everyone', group: 'Security', type: 'boolean', default: false }),
  // Payment methods shown at checkout (admin-controlled, on by default).
  D({ key: 'pay_gcash', label: 'Accept GCash', group: 'Payments', type: 'boolean', default: true }),
  D({ key: 'pay_maya', label: 'Accept Maya', group: 'Payments', type: 'boolean', default: true }),
  D({ key: 'pay_card', label: 'Accept Card', group: 'Payments', type: 'boolean', default: true }),
  D({ key: 'pay_cod', label: 'Accept Cash on delivery', group: 'Payments', type: 'boolean', default: true }),
  D({ key: 'pay_pay_at_pickup', label: 'Accept Pay at pickup', group: 'Payments', type: 'boolean', default: true }),
  D({ key: 'pay_bank_qr', label: 'Accept Bank / QR Ph', group: 'Payments', type: 'boolean', default: true }),
];

/** The settings the generic service reads and writes (everything except managed ones). */
export const GENERIC_SETTING_DEFS = SETTING_DEFS.filter((d) => !d.managed);

const DEF_BY_KEY = new Map(SETTING_DEFS.map((d) => [d.key, d]));

export function getSettingDef(key: string): SettingDef | undefined {
  return DEF_BY_KEY.get(key);
}

/** Validator for one definition's value: select must be one of its options, number must be finite. */
export function settingValueSchema(def: SettingDef): z.ZodTypeAny {
  switch (def.type) {
    case 'boolean':
      return z.boolean();
    case 'number':
      return z.number().refine(Number.isFinite, 'Must be a number');
    case 'select':
      return z.enum((def.options ?? ['']) as [string, ...string[]]);
    case 'text':
      return z.string();
  }
}
