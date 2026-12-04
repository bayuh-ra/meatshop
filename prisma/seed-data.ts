// Reference data for the seed. Pure data and helpers only (no database access).

export type ActionKey = "create" | "read" | "update" | "delete";
export type RoleScopeKey = "platform" | "all_branches" | "own_branch";
export type Grants = "all" | "all_except_theme" | Record<string, ActionKey[]>;

export const MODULES: { key: string; name: string }[] = [
  { key: "products", name: "Products" },
  { key: "branch_products", name: "Branch products" },
  { key: "discounts", name: "Discounts" },
  { key: "special_discounts", name: "Special discounts" },
  { key: "categories", name: "Categories" },
  { key: "inventory", name: "Inventory" },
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
];

export const ACTIONS: { key: ActionKey; name: string }[] = [
  { key: "create", name: "Create" },
  { key: "read", name: "Read" },
  { key: "update", name: "Update" },
  { key: "delete", name: "Delete" },
];

export const DEFAULT_ROLES: { name: string; scope: RoleScopeKey; grants: Grants }[] = [
  { name: "Platform Admin", scope: "platform", grants: "all" },
  { name: "Super Admin", scope: "all_branches", grants: "all_except_theme" },
  {
    name: "Branch Manager",
    scope: "own_branch",
    grants: {
      branch_products: ["create", "read", "update", "delete"],
      inventory: ["create", "read", "update"],
      orders: ["read", "update"],
      refunds: ["create", "read"],
      discounts: ["create", "read", "update"],
      special_discounts: ["read", "update"],
      wallet: ["read"],
      users: ["read"],
      reports: ["read"],
    },
  },
  {
    name: "Order Desk",
    scope: "own_branch",
    grants: { orders: ["read", "update"], inventory: ["read"], branch_products: ["read"] },
  },
  { name: "Butcher / Packer", scope: "own_branch", grants: { orders: ["read", "update"] } },
  { name: "Rider", scope: "own_branch", grants: { orders: ["read", "update"] } },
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
      .flatMap((m) => actions.map((a): [string, string] => [m.key, a.key]));
  }
  const moduleKeys = new Set(modules.map((m) => m.key));
  const actionKeys = new Set(actions.map((a) => a.key));
  const out: Array<[string, string]> = [];
  for (const [moduleKey, list] of Object.entries(grants)) {
    if (!moduleKeys.has(moduleKey)) throw new Error(`Unknown module in grants: ${moduleKey}`);
    for (const actionKey of list) {
      if (!actionKeys.has(actionKey)) throw new Error(`Unknown action in grants: ${actionKey}`);
      out.push([moduleKey, actionKey]);
    }
  }
  return out;
}
