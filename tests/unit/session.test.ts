import { beforeEach, describe, expect, it, vi } from "vitest";

const getSession = vi.fn();
const findUnique = vi.fn();
const findMany = vi.fn();
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("../../src/server/auth/auth", () => ({ auth: { api: { getSession: (i: unknown) => getSession(i) } } }));
vi.mock("../../src/server/db", () => ({
  prisma: {
    user: { findUnique: (i: unknown) => findUnique(i) },
    rolePermission: { findMany: (i: unknown) => findMany(i) },
  },
}));
// React.cache is per-request in Next; in unit tests make it a passthrough so each call reloads.
vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), cache: <T>(fn: T) => fn }));

import { getCurrentUser, requireCustomer, requireInternal, requireUser } from "../../src/server/auth/session";
import { can, requirePermission } from "../../src/server/authz/can";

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

  it("requirePermission throws 403 when not granted, 401 with no session", async () => {
    mockSession();
    await expect(requirePermission("orders", "delete")).rejects.toMatchObject({ status: 403 });
    await expect(requirePermission("orders", "read")).resolves.toMatchObject({ id: "u1" });
    getSession.mockResolvedValue(null);
    await expect(requirePermission("orders", "read")).rejects.toMatchObject({ status: 401 });
  });
});
