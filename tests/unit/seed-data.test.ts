import { describe, expect, it } from "vitest";
import { ACTIONS, DEFAULT_ROLES, MODULES, actionAppliesTo, expandGrants } from "../../prisma/seed-data";

const role = (name: string) => DEFAULT_ROLES.find((r) => r.name === name)!;

describe("dispatching roles", () => {
  // Assigning a rider needs the rider list as well as orders:update.
  it.each(["Branch Manager", "Order Desk"])("%s can read riders and update orders", (name) => {
    const grants = expandGrants(role(name).grants, MODULES, ACTIONS).map(([m, a]) => `${m}:${a}`);
    expect(grants).toEqual(expect.arrayContaining(["riders:read", "orders:update"]));
  });
});
const pairs = (name: string) => expandGrants(role(name).grants, MODULES, ACTIONS).map(([m, a]) => `${m}:${a}`);

describe("seed data", () => {
  it("seeds the 14 required modules plus 6 proposed", () => {
    expect(MODULES.map((m) => m.key)).toEqual(
      expect.arrayContaining([
        "products", "branch_products", "discounts", "special_discounts", "categories", "inventory", "orders",
        "refunds", "wallet", "branches", "users", "roles", "settings", "theme",
        "riders", "delivery_zones", "reports", "support", "audit_logs", "content",
      ]),
    );
    expect(MODULES).toHaveLength(21);
  });

  it("seeds the suppliers module", () => {
    expect(MODULES.find((m) => m.key === "suppliers")?.name).toBe("Suppliers");
  });

  it("seeds the content module for app content and banners", () => {
    expect(MODULES.find((m) => m.key === "content")?.name).toBe("App content");
  });

  it("gives Admin content create, read, update and delete", () => {
    expect(pairs("Admin")).toEqual(
      expect.arrayContaining(["content:create", "content:read", "content:update", "content:delete"]),
    );
  });

  it("lets Branch Manager read suppliers only", () => {
    expect((role("Branch Manager").grants as Record<string, string[]>).suppliers).toEqual(["read"]);
  });

  it("uses human-readable names", () => {
    expect(MODULES.find((m) => m.key === "branch_products")?.name).toBe("Branch products");
  });

  it("seeds create, read, update, delete and approve", () => {
    expect(ACTIONS.map((a) => a.key)).toEqual(["create", "read", "update", "delete", "approve"]);
  });

  it("makes approve a permission of inventory only", () => {
    expect(pairs("Admin")).toContain("inventory:approve");
    expect(pairs("Admin")).not.toContain("orders:approve");
    expect(actionAppliesTo("approve", "branches")).toBe(false);
    expect(actionAppliesTo("read", "branches")).toBe(true);
  });

  it("does not give Branch Manager approve by default", () => {
    expect(pairs("Branch Manager")).not.toContain("inventory:approve");
  });

  it("refuses an approve grant on another module", () => {
    expect(() => expandGrants({ orders: ["approve"] }, MODULES, ACTIONS)).toThrow();
  });

  it("gives Admin everything except theme", () => {
    expect(role("Admin")).toMatchObject({ scope: "all_branches", grants: "all_except_theme" });
  });

  it("scopes branch roles to their own branch", () => {
    for (const n of ["Branch Manager", "Order Desk", "Butcher / Packer", "Rider"]) {
      expect(role(n).scope).toBe("own_branch");
    }
  });

  it("gives Rider no permissions, so riders cannot call the admin APIs", () => {
    expect(role("Rider").grants).toEqual({});
  });

  it("gives Order Desk orders read+update but no delete", () => {
    expect((role("Order Desk").grants as Record<string, string[]>).orders).toEqual(["read", "update"]);
  });
});

describe("expandGrants", () => {
  it("expands 'all' to every module x CRUD action plus inventory approve (85 pairs)", () => {
    expect(pairs("Super Admin")).toHaveLength(85);
  });

  it("expands 'all_except_theme' to 81 pairs with no theme", () => {
    const p = pairs("Admin");
    expect(p).toHaveLength(81);
    expect(p.some((x) => x.startsWith("theme:"))).toBe(false);
  });

  it("expands Order Desk to exactly five pairs", () => {
    expect([...pairs("Order Desk")].sort()).toEqual([
      "branch_products:read", "inventory:read", "orders:read", "orders:update", "riders:read",
    ]);
  });

  it("throws on an unknown module or action key", () => {
    expect(() => expandGrants({ nope: ["read"] }, MODULES, ACTIONS)).toThrow();
    expect(() => expandGrants({ orders: ["fly" as never] }, MODULES, ACTIONS)).toThrow();
  });
});
