import { beforeEach, describe, expect, it, vi } from "vitest";

const { prisma } = vi.hoisted(() => ({ prisma: {
  user: { findMany: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn() },
  session: { deleteMany: vi.fn() },
  $transaction: vi.fn(),
} }));
vi.mock("../../lib/db", () => ({ prisma }));

import { forceLogOutClientAdmin, listClientAdmins, setClientAdminStatus } from "../../services/platform/client-admins";
import { clientAdminStatusSchema } from "../../schema/platform";

const ID = "11111111-1111-4111-8111-111111111111";
const target = (o = {}) => ({ id: ID, userType: "admin", status: "active", roleId: "r", branchId: null, role: { scope: "all_branches" }, suspendedByPlatform: false, ...o });

beforeEach(() => {
  vi.clearAllMocks();
  prisma.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(prisma));
  prisma.user.findMany.mockResolvedValue([]);
  prisma.user.findUnique.mockResolvedValue(target());
  prisma.user.updateMany.mockResolvedValue({ count: 1 });
  prisma.session.deleteMany.mockResolvedValue({ count: 2 });
});

describe("listClientAdmins", () => {
  it("lists only the shop's admin accounts, never LAP IT or customers", async () => {
    await listClientAdmins();
    const where = prisma.user.findMany.mock.calls[0][0].where;
    expect(where).toEqual({ userType: "admin" });
  });
});

describe("setClientAdminStatus", () => {
  it("suspends an active admin and ends their sessions in the same step", async () => {
    await setClientAdminStatus(ID, "suspended");
    expect(prisma.user.updateMany).toHaveBeenCalledWith({ where: expect.objectContaining({ id: ID, status: "active" }), data: { status: "suspended", suspendedByPlatform: true } });
    expect(prisma.session.deleteMany).toHaveBeenCalledWith({ where: { userId: ID } });
  });
  it("locks an account the shop had already suspended", async () => {
    prisma.user.findUnique.mockResolvedValue(target({ status: "suspended" }));
    await setClientAdminStatus(ID, "suspended");
    expect(prisma.user.updateMany).toHaveBeenCalledWith({ where: expect.objectContaining({ status: "suspended", suspendedByPlatform: false }), data: { status: "suspended", suspendedByPlatform: true } });
  });
  it("does nothing when LAP IT already suspended it", async () => {
    prisma.user.findUnique.mockResolvedValue(target({ status: "suspended", suspendedByPlatform: true }));
    await setClientAdminStatus(ID, "suspended");
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });
  it("reactivates a suspended admin without touching sessions", async () => {
    prisma.user.findUnique.mockResolvedValue(target({ status: "suspended" }));
    await setClientAdminStatus(ID, "active");
    expect(prisma.user.updateMany).toHaveBeenCalledWith({ where: expect.objectContaining({ status: "suspended" }), data: { status: "active", suspendedByPlatform: false } });
    expect(prisma.session.deleteMany).not.toHaveBeenCalled();
  });
  it("answers 404 for a user that is not a shop admin", async () => {
    for (const userType of ["super_admin", "branch_staff", "customer"]) {
      prisma.user.findUnique.mockResolvedValue(target({ userType }));
      await expect(setClientAdminStatus(ID, "suspended")).rejects.toMatchObject({ status: 404 });
    }
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(setClientAdminStatus(ID, "suspended")).rejects.toMatchObject({ status: 404 });
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });
  it("refuses to change a deactivated admin", async () => {
    prisma.user.findUnique.mockResolvedValue(target({ status: "deactivated" }));
    await expect(setClientAdminStatus(ID, "active")).rejects.toMatchObject({ status: 409 });
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });
  it("answers 409 when the account changed in between", async () => {
    prisma.user.updateMany.mockResolvedValue({ count: 0 });
    await expect(setClientAdminStatus(ID, "suspended")).rejects.toMatchObject({ status: 409 });
  });
});

describe("forceLogOutClientAdmin", () => {
  it("ends every session of a shop admin", async () => {
    expect(await forceLogOutClientAdmin(ID)).toEqual({ ended: 2 });
    expect(prisma.session.deleteMany).toHaveBeenCalledWith({ where: { userId: ID } });
  });
  it("never logs out a LAP IT account", async () => {
    prisma.user.findUnique.mockResolvedValue(target({ userType: "super_admin" }));
    await expect(forceLogOutClientAdmin(ID)).rejects.toMatchObject({ status: 404 });
    expect(prisma.session.deleteMany).not.toHaveBeenCalled();
  });
});

describe("clientAdminStatusSchema", () => {
  it("accepts only active or suspended", () => {
    expect(clientAdminStatusSchema.safeParse({ status: "suspended" }).success).toBe(true);
    expect(clientAdminStatusSchema.safeParse({ status: "active" }).success).toBe(true);
    expect(clientAdminStatusSchema.safeParse({ status: "deactivated" }).success).toBe(false);
  });
});
