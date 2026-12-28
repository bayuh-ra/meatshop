// Reference data for the seed. Pure data and helpers only (no database access).

export type ActionKey = "create" | "read" | "update" | "delete" | "approve" | "remit";
export type RoleScopeKey = "platform" | "all_branches" | "own_branch";
export type Grants = "all" | "all_except_theme" | Record<string, ActionKey[]>;

export const MODULES: { key: string; name: string }[] = [
  { key: "products", name: "Products" },
  { key: "branch_products", name: "Branch products" },
  { key: "discounts", name: "Discounts" },
  { key: "special_discounts", name: "Special discounts" },
  { key: "categories", name: "Categories" },
  { key: "inventory", name: "Inventory" },
  { key: "suppliers", name: "Suppliers" },
  { key: "orders", name: "Orders" },
  { key: "refunds", name: "Refunds" },
  { key: "wallet", name: "Wallet" },
  { key: "branches", name: "Branches" },
  { key: "users", name: "Users" },
  { key: "roles", name: "Roles" },
  { key: "settings", name: "Settings" },
  { key: "theme", name: "Theme" },
  // Proposed modules (beyond the 14 required).
  { key: "riders", name: "Riders" },
  { key: "delivery_zones", name: "Delivery zones" },
  { key: "reports", name: "Reports" },
  { key: "support", name: "Support" },
  { key: "audit_logs", name: "Audit logs" },
  { key: "content", name: "App content" },
  { key: "cod", name: "COD / Remittance" },
];

export const ACTIONS: { key: ActionKey; name: string }[] = [
  { key: "create", name: "Create" },
  { key: "read", name: "Read" },
  { key: "update", name: "Update" },
  { key: "delete", name: "Delete" },
  { key: "approve", name: "Approve" },
  { key: "remit", name: "Remit" },
];

/** Actions that only make sense for some modules. Every other action applies to every module without its own list below. */
export const ACTION_MODULES: Partial<Record<ActionKey, string[]>> = { approve: ["inventory"], remit: ["cod"] };

/** Modules that have only these actions, so the permission grid gets no toggles that guard nothing. */
export const MODULE_ACTIONS: Record<string, ActionKey[]> = { cod: ["remit"] };

export function actionAppliesTo(actionKey: string, moduleKey: string): boolean {
  const modules = ACTION_MODULES[actionKey as ActionKey];
  const actions = MODULE_ACTIONS[moduleKey];
  return (!modules || modules.includes(moduleKey)) && (!actions || actions.includes(actionKey as ActionKey));
}

export const DEFAULT_ROLES: { name: string; scope: RoleScopeKey; grants: Grants }[] = [
  { name: "Super Admin", scope: "platform", grants: "all" },
  { name: "Admin", scope: "all_branches", grants: "all_except_theme" },
  {
    name: "Branch Manager",
    scope: "own_branch",
    grants: {
      branch_products: ["create", "read", "update", "delete"],
      inventory: ["create", "read", "update"],
      suppliers: ["read"],
      orders: ["read", "update"],
      riders: ["read"],
      refunds: ["create", "read"],
      discounts: ["create", "read", "update"],
      special_discounts: ["read", "update"],
      wallet: ["read"],
      users: ["read"],
      reports: ["read"],
      cod: ["remit"],
    },
  },
  {
    name: "Order Desk",
    scope: "own_branch",
    grants: { orders: ["read", "update"], riders: ["read"], inventory: ["read"], branch_products: ["read"] },
  },
  { name: "Butcher / Packer", scope: "own_branch", grants: { orders: ["read", "update"] } },
  // Riders hold no permissions: /api/rider/* is guarded by requireRider and limited to their own orders.
  { name: "Rider", scope: "own_branch", grants: {} },
];

/** Expands a role's grants into (moduleKey, actionKey) pairs. Throws on unknown keys. */
export function expandGrants(
  grants: Grants,
  modules: { key: string }[],
  actions: { key: string }[],
): Array<[string, string]> {
  if (grants === "all" || grants === "all_except_theme") {
    const skipTheme = grants === "all_except_theme";
    return modules
      .filter((m) => !(skipTheme && m.key === "theme"))
      .flatMap((m) => actions.filter((a) => actionAppliesTo(a.key, m.key)).map((a): [string, string] => [m.key, a.key]));
  }
  const moduleKeys = new Set(modules.map((m) => m.key));
  const actionKeys = new Set(actions.map((a) => a.key));
  const out: Array<[string, string]> = [];
  for (const [moduleKey, list] of Object.entries(grants)) {
    if (!moduleKeys.has(moduleKey)) throw new Error(`Unknown module in grants: ${moduleKey}`);
    for (const actionKey of list) {
      if (!actionKeys.has(actionKey)) throw new Error(`Unknown action in grants: ${actionKey}`);
      if (!actionAppliesTo(actionKey, moduleKey)) throw new Error(`${actionKey} does not apply to ${moduleKey}`);
      out.push([moduleKey, actionKey]);
    }
  }
  return out;
}

// ---------- Platform and shop starting data (TECH-STACK 8.5, 8.12, 8.16) ----------

/** Feature switches: Counter orders and rider–customer messages start OFF. */
export const FEATURE_FLAGS: { key: string; isEnabled: boolean; description: string }[] = [
  { key: "delivery", isEnabled: true, description: "Home delivery orders" },
  { key: "pickup", isEnabled: true, description: "Store pickup orders" },
  { key: "inventory", isEnabled: true, description: "Inventory: batches, expiry, receiving, physical counts" },
  { key: "reports", isEnabled: true, description: "Reports and exports" },
  { key: "counter_orders", isEnabled: false, description: "Walk-in and phone orders (Counter)" },
  { key: "rider_messages", isEnabled: false, description: "Messages between rider and customer" },
];

/** Plan limits set by the platform owner (values from the client demo's plan). */
export const PLAN_LIMITS: { key: string; value: number }[] = [
  { key: "branches", value: 1 },
  { key: "staff", value: 10 },
  { key: "riders", value: 30 },
  { key: "products", value: 120 },
];

/** Starting theme (current brand red); the client will pick final colors later. */
export const DEFAULT_THEME = { primaryColor: "#c8151d", accentColor: "#ae754d", defaultMode: "light" as const };

/** Senior Citizen and PWD programs: 5% up to ₱2,500 per week (Monday start), not combinable, not VAT exempt. */
export const SPECIAL_DISCOUNT_PROGRAMS: { code: string; name: string }[] = [
  { code: "SENIOR", name: "Senior Citizen" },
  { code: "PWD", name: "Person with Disability" },
];
export const SPECIAL_DISCOUNT_DEFAULTS = {
  ratePercent: "5.00",
  purchaseCapCents: 250_000,
  period: "weekly" as const,
  weekStartDay: 1,
  carryOverUnused: false,
  vatExempt: false,
  combinableWithPromos: false,
  isActive: true,
};
