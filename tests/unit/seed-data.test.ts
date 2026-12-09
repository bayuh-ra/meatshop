import { describe, expect, it } from "vitest";
import { ACTIONS, DEFAULT_ROLES, MODULES, expandGrants } from "../../prisma/seed-data";

const role = (name: string) => DEFAULT_ROLES.find((r) => r.name === name)!;
const pairs = (name: string) => expandGrants(role(name).grants, MODULES, ACTIONS).map(([m, a]) => `${m}:${a}`);

describe("seed data", () => {
  it("seeds the 14 required modules plus 6 proposed", () => {
    expect(MODULES.map((m) => m.key)).toEqual(
      expect.arrayContaining([
        "products", "branch_products", "discounts", "special_discounts", "categories", "inventory", "orders",
        "refunds", "wallet", "branches", "users", "roles", "settings", "theme",
        "riders", "delivery_zones", "reports", "support", "audit_logs",
      ]),
    );
    expect(MODULES).toHaveLength(20);
  });

  it("seeds the suppliers module", () => {
    expect(MODULES.find((m) => m.key === "suppliers")?.name).toBe("Suppliers");
  });

  it("lets Branch Manager read suppliers only", () => {
    expect((role("Branch Manager").grants as Record<string, string[]>).suppliers).toEqual(["read"]);
  });

  it("uses human-readable names", () => {
    expect(MODULES.find((m) => m.key === "branch_products")?.name).toBe("Branch products");
  });

  it("seeds exactly create, read, update, delete", () => {
    expect(ACTIONS.map((a) => a.key)).toEqual(["create", "read", "update", "delete"]);
  });

  it("gives Admin everything except theme", () => {
    expect(role("Admin")).toMatchObject({ scope: "all_branches", grants: "all_except_theme" });
  });

  it("scopes branch roles to their own branch", () => {
    for (const n of ["Branch Manager", "Order Desk", "Butcher / Packer", "Rider"]) {
      expect(role(n).scope).toBe("own_branch");
    }
  });

  it("gives Order Desk orders read+update but no delete", () => {
    expect((role("Order Desk").grants as Record<string, string[]>).orders).toEqual(["read", "update"]);
  });
});

describe("expandGrants", () => {
  it("expands 'all' to every module x action (80 pairs)", () => {
    expect(pairs("Super Admin")).toHaveLength(80);
  });

  it("expands 'all_except_theme' to 76 pairs with no theme", () => {
    const p = pairs("Admin");
    expect(p).toHaveLength(76);
    expect(p.some((x) => x.startsWith("theme:"))).toBe(false);
  });

  it("expands Order Desk to exactly four pairs", () => {
    expect([...pairs("Order Desk")].sort()).toEqual([
      "branch_products:read", "inventory:read", "orders:read", "orders:update",
    ]);
  });

  it("throws on an unknown module or action key", () => {
    expect(() => expandGrants({ nope: ["read"] }, MODULES, ACTIONS)).toThrow();
    expect(() => expandGrants({ orders: ["fly" as never] }, MODULES, ACTIONS)).toThrow();
  });
});
