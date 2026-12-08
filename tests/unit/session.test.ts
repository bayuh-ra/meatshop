import { beforeEach, describe, expect, it, vi } from "vitest";

const getSession = vi.fn();
const findUnique = vi.fn();
const findMany = vi.fn();
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("../../lib/auth/auth", () => ({ auth: { api: { getSession: (i: unknown) => getSession(i) } } }));
vi.mock("../../lib/db", () => ({
  prisma: {
    user: { findUnique: (i: unknown) => findUnique(i) },
    rolePermission: { findMany: (i: unknown) => findMany(i) },
  },
}));
// React.cache is per-request in Next; in unit tests make it a passthrough so each call reloads.
vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), cache: <T>(fn: T) => fn }));

import { getCurrentUser, requireCustomer, requireInternal, requirePlatform, requireUser } from "../../lib/auth/session";
import { can, requirePermission } from "../../lib/rbac/can";

const row = (o: Record<string, unknown> = {}) => ({
  id: "u1",
  email: "a@b.com",
  userType: "branch_staff",
  status: "active",
  roleId: "r1",
  branchId: "branch-a",
  role: { scope: "own_branch" },
  ...o,
});
const mockSession = (o: Record<string, unknown> = {}) => {
  getSession.mockResolvedValue({ user: { id: "u1" }, session: {} });
  findUnique.mockResolvedValue(row(o));
};
const customerRow = { userType: "customer", roleId: null, branchId: null, role: null };

describe("session guards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    findMany.mockResolvedValue([{ permission: { module: { key: "orders" }, action: { key: "read" } } }]);
  });

  it("returns null with no session", async () => {
    getSession.mockResolvedValue(null);
    expect(await getCurrentUser()).toBeNull();
    await expect(requireUser()).rejects.toMatchObject({ status: 401 });
  });

  it("returns null when the user row is gone", async () => {
    getSession.mockResolvedValue({ user: { id: "u1" } });
    findUnique.mockResolvedValue(null);
    expect(await getCurrentUser()).toBeNull();
  });

  it("reloads status, role and branch from the database", async () => {
    mockSession();
    expect(await getCurrentUser()).toEqual({
      id: "u1",
      email: "a@b.com",
      userType: "branch_staff",
      status: "active",
      roleId: "r1",
      branchId: "branch-a",
      roleScope: "own_branch",
    });
    expect(findUnique).toHaveBeenCalledTimes(1);
  });

  it("rejects a suspended user whose cookie is still valid", async () => {
    mockSession({ status: "suspended" });
    await expect(requireUser()).rejects.toMatchObject({ status: 401 });
  });

  it("getCurrentUser returns null for suspended and deactivated users", async () => {
    mockSession({ status: "suspended" });
    expect(await getCurrentUser()).toBeNull();
    mockSession({ status: "deactivated" });
    expect(await getCurrentUser()).toBeNull();
    await expect(requireUser()).rejects.toMatchObject({ status: 401 });
  });

  it("rejects a customer from requireInternal", async () => {
    mockSession(customerRow);
    await expect(requireInternal()).rejects.toMatchObject({ status: 403 });
  });

  it("accepts internal users in requireInternal", async () => {
    mockSession();
    await expect(requireInternal()).resolves.toMatchObject({ id: "u1" });
  });

  it("rejects staff from requireCustomer, accepts customers", async () => {
    mockSession();
    await expect(requireCustomer()).rejects.toMatchObject({ status: 403 });
    mockSession(customerRow);
    await expect(requireCustomer()).resolves.toMatchObject({ userType: "customer" });
  });
});

describe("can / requirePermission", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    findMany.mockResolvedValue([{ permission: { module: { key: "orders" }, action: { key: "read" } } }]);
  });

  it("grants from the role's permissions and denies others", async () => {
    mockSession();
    const user = (await getCurrentUser())!;
    expect(await can(user, "orders", "read")).toBe(true);
    expect(await can(user, "orders", "delete")).toBe(false);
  });

  it("denies a role-less non-admin without querying", async () => {
    const user = {
      id: "u",
      email: "e",
      userType: "branch_staff",
      status: "active",
      roleId: null,
      branchId: null,
      roleScope: null,
    } as const;
    expect(await can(user, "orders", "read")).toBe(false);
    expect(findMany).not.toHaveBeenCalled();
  });

  it("denies a branch_staff user whose role is not own_branch scoped", async () => {
    for (const scope of ["all_branches", "platform"]) {
      mockSession({ role: { scope } });
      const user = (await getCurrentUser())!;
      expect(await can(user, "orders", "read")).toBe(false);
    }
  });

  it("denies a admin whose role is not all_branches scoped", async () => {
    for (const scope of ["own_branch", "platform"]) {
      mockSession({ userType: "admin", branchId: null, role: { scope } });
      expect(await can((await getCurrentUser())!, "orders", "read")).toBe(false);
    }
    mockSession({ userType: "admin", branchId: null, role: { scope: "all_branches" } });
    expect(await can((await getCurrentUser())!, "orders", "read")).toBe(true);
  });

  it("still allows a super admin regardless of role scope or role", async () => {
    mockSession({ userType: "super_admin", roleId: null, branchId: null, role: null });
    expect(await can((await getCurrentUser())!, "orders", "approve")).toBe(true);
  });

  it("requirePermission throws 403 when not granted, 401 with no session", async () => {
    mockSession();
    await expect(requirePermission("orders", "delete")).rejects.toMatchObject({ status: 403 });
    await expect(requirePermission("orders", "read")).resolves.toMatchObject({ id: "u1" });
    getSession.mockResolvedValue(null);
    await expect(requirePermission("orders", "read")).rejects.toMatchObject({ status: 401 });
  });

  it("keeps the LAP IT platform account out of the shop's staff area and admin APIs", async () => {
    mockSession({ userType: "super_admin", roleId: null, branchId: null, role: null });
    await expect(requireInternal()).rejects.toMatchObject({ status: 403, code: "PLATFORM_ACCOUNT" });
    await expect(requirePermission("users", "create")).rejects.toMatchObject({ status: 403 });
  });

  it("requirePlatform lets in only the LAP IT platform account", async () => {
    mockSession({ userType: "super_admin", roleId: null, branchId: null, role: null });
    await expect(requirePlatform()).resolves.toMatchObject({ userType: "super_admin" });
    mockSession({ userType: "admin", role: { scope: "all_branches" } });
    await expect(requirePlatform()).rejects.toMatchObject({ status: 403 });
    mockSession(customerRow);
    await expect(requirePlatform()).rejects.toMatchObject({ status: 403 });
    getSession.mockResolvedValue(null);
    await expect(requirePlatform()).rejects.toMatchObject({ status: 401 });
  });
});
