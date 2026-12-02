import { describe, expect, it } from "vitest";
import { hasPermission, permissionKey } from "../../src/server/authz/permissions";

const base = { status: "active" } as const;
const staff = { ...base, userType: "branch_staff" } as const;
const customer = { ...base, userType: "customer" } as const;
const platformAdmin = { ...base, userType: "platform_admin" } as const;
const superAdmin = { ...base, userType: "super_admin" } as const;
const g = new Set(["orders:read", "orders:update"]);

describe("permissionKey", () => {
  it("joins module and action", () => expect(permissionKey("orders", "update")).toBe("orders:update"));
});

describe("hasPermission", () => {
  it("allows a granted action", () => expect(hasPermission(staff, g, "orders", "update")).toBe(true));
  it("denies an action not granted", () => expect(hasPermission(staff, g, "orders", "delete")).toBe(false));
  it("denies everything to customers", () =>
    expect(hasPermission(customer, new Set(["orders:read"]), "orders", "read")).toBe(false));
  it("denies everything to suspended users", () =>
    expect(hasPermission({ ...staff, status: "suspended" }, g, "orders", "read")).toBe(false));
  it("allows a platform admin any action, including new ones", () =>
    expect(hasPermission(platformAdmin, new Set(), "orders", "approve")).toBe(true));
  it("denies a suspended platform admin", () =>
    expect(hasPermission({ ...platformAdmin, status: "suspended" }, new Set(), "orders", "read")).toBe(false));
  it("denies super admin the theme module unless granted", () => {
    expect(hasPermission(superAdmin, new Set(["orders:read"]), "theme", "update")).toBe(false);
    expect(hasPermission(superAdmin, new Set(["theme:update"]), "theme", "update")).toBe(true);
  });
});
