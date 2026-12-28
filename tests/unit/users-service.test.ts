import { beforeEach, describe, expect, it, vi } from "vitest";

const { prisma, createUserWithPassword, sendVerificationEmail } = vi.hoisted(() => ({ prisma: {
  user: { findMany: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn() },
  role: { findUnique: vi.fn(), findMany: vi.fn() },
  branch: { findUnique: vi.fn(), findMany: vi.fn() },
  session: { deleteMany: vi.fn() },
  rolePermission: { findMany: vi.fn() },
  $transaction: vi.fn(),
},
  createUserWithPassword: vi.fn(),
  sendVerificationEmail: vi.fn(),
}));
vi.mock("../../lib/db", () => ({ prisma }));
vi.mock("../../lib/auth/create-user", () => ({ createUserWithPassword }));
vi.mock("../../lib/auth/auth", () => ({ auth: { api: { sendVerificationEmail } } }));

import { createInternalUserSchema, updateInternalUserSchema } from "../../schema/access";
import { createInternalUser, listInternalUsers, updateInternalUser, deactivateInternalUser } from "../../services/access/users";
import type { SessionUser } from "../../lib/auth/session";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const ROLE = "33333333-3333-4333-8333-333333333333";

const user = (o: Partial<SessionUser>): SessionUser => ({
  id: "actor", email: "a@x.com", userType: "branch_staff", status: "active", roleId: "r-mgr", branchId: A, roleScope: "own_branch", ...o,
});
const managerA = user({});
const admin = user({ id: "sa", userType: "admin", branchId: null, roleScope: "all_branches" });
const platform = user({ id: "pa", userType: "super_admin", branchId: null, roleScope: null });

const base = { email: "s@x.com", username: "sam.cruz", name: "Sam", password: "Correct-horse-9", userType: "branch_staff" as const, roleId: ROLE, branchId: A };
const target = (o = {}) => ({ id: "t1", userType: "branch_staff", status: "active", roleId: ROLE, branchId: A, role: { scope: "own_branch" }, suspendedByPlatform: false, ...o });

beforeEach(() => {
  vi.clearAllMocks();
  prisma.role.findUnique.mockResolvedValue({ id: ROLE, scope: "own_branch", rolePermissions: [] });
  prisma.rolePermission.findMany.mockResolvedValue([]);
  prisma.branch.findUnique.mockResolvedValue({ id: A });
  prisma.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(prisma));
  prisma.user.findMany.mockResolvedValue([]);
  prisma.user.updateMany.mockResolvedValue({ count: 1 });
  prisma.session.deleteMany.mockResolvedValue({ count: 0 });
  createUserWithPassword.mockResolvedValue({ userId: "new-id" });
  sendVerificationEmail.mockResolvedValue({ status: true });
});

describe("schemas", () => {
  it("requires a branch for branch staff", () =>
    expect(createInternalUserSchema.safeParse({ ...base, branchId: undefined }).success).toBe(false));
  it("never lets anyone create a super admin through the API", () =>
    expect(createInternalUserSchema.safeParse({ ...base, userType: "super_admin" }).success).toBe(false));
  it("accepts valid branch staff and admin without branch", () => {
    expect(createInternalUserSchema.safeParse(base).success).toBe(true);
    expect(createInternalUserSchema.safeParse({ ...base, userType: "admin", branchId: undefined }).success).toBe(true);
  });
  it("rejects an empty update", () => expect(updateInternalUserSchema.safeParse({}).success).toBe(false));
});

describe("listInternalUsers", () => {
  it("lists only own-branch users for branch staff", async () => {
    await listInternalUsers(managerA);
    expect(prisma.user.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ branchId: A }) }));
  });
  it("lists all internal users for a admin, never customers", async () => {
    await listInternalUsers(admin);
    const where = prisma.user.findMany.mock.calls[0][0].where;
    expect(where.branchId).toBeUndefined();
    expect(where.userType.in).not.toContain("customer");
  });
  it("never lists LAP IT platform accounts (super_admin) in the shop's Users", async () => {
    await listInternalUsers(admin);
    const where = prisma.user.findMany.mock.calls[0][0].where;
    expect(where.userType.in).not.toContain("super_admin");
  });
});

describe("createInternalUser", () => {
  it("stops a branch manager creating staff in another branch", async () => {
    await expect(createInternalUser(managerA, { ...base, branchId: B })).rejects.toMatchObject({ status: 403 });
    expect(createUserWithPassword).not.toHaveBeenCalled();
  });
  it("stops a branch manager creating a admin", async () => {
    prisma.role.findUnique.mockResolvedValue({ id: ROLE, scope: "all_branches", rolePermissions: [] });
    await expect(createInternalUser(managerA, { ...base, userType: "admin", branchId: undefined })).rejects.toMatchObject({ status: 403 });
  });
  it("stops a user giving a role with a wider scope than their own", async () => {
    prisma.role.findUnique.mockResolvedValue({ id: ROLE, scope: "all_branches", rolePermissions: [] });
    await expect(createInternalUser(managerA, base)).rejects.toMatchObject({ status: 403 });
  });
  it("rejects a role whose scope does not match the user type with a roleId field error", async () => {
    prisma.role.findUnique.mockResolvedValue({ id: ROLE, scope: "own_branch" });
    await expect(createInternalUser(admin, { ...base, userType: "admin", branchId: undefined })).rejects.toMatchObject({
      status: 400, fields: { roleId: [expect.any(String)] },
    });
  });
  it("rejects an unknown role or branch with 400", async () => {
    prisma.role.findUnique.mockResolvedValueOnce(null);
    await expect(createInternalUser(admin, base)).rejects.toMatchObject({ status: 400, fields: { roleId: expect.any(Array) } });
    prisma.branch.findUnique.mockResolvedValueOnce(null);
    await expect(createInternalUser(admin, base)).rejects.toMatchObject({ status: 400, fields: { branchId: expect.any(Array) } });
  });
  it("creates branch staff in own branch, records creator and sends an invite without the password", async () => {
    await expect(createInternalUser(managerA, base)).resolves.toEqual({ id: "new-id" });
    expect(createUserWithPassword).toHaveBeenCalledWith(expect.objectContaining({
      email: "s@x.com", username: "sam.cruz", userType: "branch_staff", roleId: ROLE, branchId: A, createdById: "actor",
    }));
    // The invite is the verification email; only the address is passed, never the password.
    expect(sendVerificationEmail).toHaveBeenCalledWith({ body: { email: "s@x.com", callbackURL: "/email-verified" } });
  });
  it("lets a admin create a admin with no branch", async () => {
    prisma.role.findUnique.mockResolvedValue({ id: ROLE, scope: "all_branches", rolePermissions: [] });
    await createInternalUser(admin, { ...base, userType: "admin", branchId: A });
    expect(createUserWithPassword).toHaveBeenCalledWith(expect.objectContaining({ userType: "admin", branchId: null }));
  });
  it("still succeeds when the invite email fails", async () => {
    sendVerificationEmail.mockRejectedValue(new Error("smtp"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(createInternalUser(admin, base)).resolves.toEqual({ id: "new-id" });
  });
});

describe("adding a rider from the Users screen", () => {
  const rider = { vehicle: "motorcycle" as const, plateNo: "ABC 1234", phone: "0917 123 4567" };
  beforeEach(() => {
    prisma.role.findUnique.mockResolvedValue({ id: ROLE, name: "Rider", scope: "own_branch", rolePermissions: [] });
    prisma.branch.findUnique.mockResolvedValue({ id: A, type: "store" });
  });

  it("saves the vehicle details with the login", async () => {
    await createInternalUser(admin, { ...base, rider });
    expect(createUserWithPassword).toHaveBeenCalledWith(expect.objectContaining({ rider: { ...rider, navApp: null } }));
  });
  it("refuses a rider without vehicle details", async () => {
    await expect(createInternalUser(admin, base)).rejects.toMatchObject({ status: 400, fields: { roleId: [expect.any(String)] } });
    expect(createUserWithPassword).not.toHaveBeenCalled();
  });
  it("refuses a rider at a branch that is not a store", async () => {
    prisma.branch.findUnique.mockResolvedValue({ id: A, type: "storage" });
    await expect(createInternalUser(admin, { ...base, rider })).rejects.toMatchObject({ status: 400, fields: { branchId: [expect.any(String)] } });
  });
  it("ignores vehicle details for any other role", async () => {
    prisma.role.findUnique.mockResolvedValue({ id: ROLE, name: "Order Desk", scope: "own_branch", rolePermissions: [] });
    await createInternalUser(admin, { ...base, rider });
    expect(createUserWithPassword.mock.calls[0][0].rider).toBeUndefined();
  });
  it("refuses changing an account without vehicle details to Rider", async () => {
    prisma.user.findUnique.mockResolvedValue(target({ rider: null }));
    await expect(updateInternalUser(admin, "t1", { roleId: ROLE })).rejects.toMatchObject({ status: 400, fields: { roleId: [expect.any(String)] } });
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });
  it("lets an account that has vehicle details become a Rider again", async () => {
    prisma.user.findUnique.mockResolvedValue(target({ rider: { id: "rd1" } }));
    await expect(updateInternalUser(admin, "t1", { roleId: ROLE })).resolves.toEqual({ id: "t1" });
  });
  it("schema needs a plate number, and stores it in capitals", () => {
    expect(createInternalUserSchema.safeParse({ ...base, rider: { ...rider, plateNo: " " } }).success).toBe(false);
    expect(createInternalUserSchema.parse({ ...base, rider: { ...rider, plateNo: "abc 1" } }).rider?.plateNo).toBe("ABC 1");
  });
});

describe("updateInternalUser", () => {
  beforeEach(() => prisma.user.findUnique.mockResolvedValue(target()));

  it("404s an unknown user", async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(updateInternalUser(admin, "x", { name: "N" })).rejects.toMatchObject({ status: 404 });
  });
  it("never edits a super admin", async () => {
    prisma.user.findUnique.mockResolvedValue(target({ userType: "super_admin", branchId: null, role: null }));
    await expect(updateInternalUser(platform, "pa2", { name: "N" })).rejects.toMatchObject({ status: 403 });
  });
  it("stops a manager editing a user of another branch", async () => {
    prisma.user.findUnique.mockResolvedValue(target({ branchId: B }));
    await expect(updateInternalUser(managerA, "t1", { name: "N" })).rejects.toMatchObject({ status: 403 });
  });
  it("stops a manager moving a user to another branch", async () => {
    await expect(updateInternalUser(managerA, "t1", { branchId: B })).rejects.toMatchObject({ status: 403 });
  });
  it("stops anyone changing their own role, status or branch, but allows their name", async () => {
    prisma.user.findUnique.mockResolvedValue(target({ id: "actor" }));
    await expect(updateInternalUser(managerA, "actor", { status: "suspended" })).rejects.toMatchObject({ status: 403 });
    await expect(updateInternalUser(managerA, "actor", { roleId: ROLE })).rejects.toMatchObject({ status: 403 });
    await expect(updateInternalUser(managerA, "actor", { name: "Me" })).resolves.toBeDefined();
  });
  it("stops assigning a wider role than the actor's own", async () => {
    prisma.role.findUnique.mockResolvedValue({ id: ROLE, scope: "all_branches", rolePermissions: [] });
    await expect(updateInternalUser(managerA, "t1", { roleId: ROLE })).rejects.toMatchObject({ status: 403 });
  });
  it("rejects a role that does not match the target's type", async () => {
    prisma.user.findUnique.mockResolvedValue(target({ userType: "admin", branchId: null, role: { scope: "all_branches" } }));
    prisma.role.findUnique.mockResolvedValue({ id: ROLE, scope: "own_branch" });
    await expect(updateInternalUser(admin, "t1", { roleId: ROLE })).rejects.toMatchObject({ status: 400, fields: { roleId: expect.any(Array) } });
  });
  it("updates and ends sessions when suspending", async () => {
    await updateInternalUser(managerA, "t1", { status: "suspended" });
    expect(prisma.user.updateMany).toHaveBeenCalledWith({ where: { id: "t1", userType: "branch_staff", branchId: A, status: "active", roleId: ROLE, suspendedByPlatform: false }, data: { status: "suspended" } });
    expect(prisma.session.deleteMany).toHaveBeenCalledWith({ where: { userId: "t1" } });
  });
  it("refuses any status change on an account LAP IT suspended, but allows a name change", async () => {
    prisma.user.findUnique.mockResolvedValue(target({ userType: "admin", branchId: null, role: { scope: "all_branches" }, status: "suspended", suspendedByPlatform: true }));
    await expect(updateInternalUser(admin, "t1", { status: "active" })).rejects.toMatchObject({ status: 403, message: expect.stringContaining("LAP IT") });
    await expect(deactivateInternalUser(admin, "t1")).rejects.toMatchObject({ status: 403 });
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
    await expect(updateInternalUser(admin, "t1", { name: "New" })).resolves.toEqual({ id: "t1" });
  });
  it("does not end sessions for a name change", async () => {
    await updateInternalUser(managerA, "t1", { name: "New" });
    expect(prisma.session.deleteMany).not.toHaveBeenCalled();
  });
  it("schema rejects deactivated in PATCH, so users:update alone cannot deactivate", () =>
    expect(updateInternalUserSchema.safeParse({ status: "deactivated" }).success).toBe(false));
  it("service refuses a deactivated status through the PATCH path", async () => {
    await expect(updateInternalUser(admin, "t1", { status: "deactivated" } as never)).rejects.toMatchObject({ status: 403 });
  });
  it("update-only actor cannot reactivate a deactivated user", async () => {
    prisma.user.findUnique.mockResolvedValue(target({ status: "deactivated" }));
    await expect(updateInternalUser(managerA, "t1", { status: "active" })).rejects.toMatchObject({ status: 403 });
    await expect(updateInternalUser(managerA, "t1", { status: "active" }, { canDelete: false })).rejects.toMatchObject({ status: 403 });
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });
  it("actor with delete permission can reactivate a deactivated user", async () => {
    prisma.user.findUnique.mockResolvedValue(target({ status: "deactivated" }));
    await expect(updateInternalUser(managerA, "t1", { status: "active" }, { canDelete: true })).resolves.toEqual({ id: "t1" });
  });
  it("update-only actor can reactivate a suspended user", async () => {
    prisma.user.findUnique.mockResolvedValue(target({ status: "suspended" }));
    await expect(updateInternalUser(managerA, "t1", { status: "active" })).resolves.toEqual({ id: "t1" });
  });
  it("409s when the guarded write matches nothing (concurrent change)", async () => {
    prisma.user.updateMany.mockResolvedValue({ count: 0 });
    await expect(updateInternalUser(managerA, "t1", { name: "N" })).rejects.toMatchObject({ status: 409 });
  });
  it("409 on a suspend leaves sessions untouched", async () => {
    prisma.user.updateMany.mockResolvedValue({ count: 0 });
    await expect(updateInternalUser(managerA, "t1", { status: "suspended" })).rejects.toMatchObject({ status: 409 });
    expect(prisma.session.deleteMany).not.toHaveBeenCalled();
  });
  it("update-only actor cannot move a deactivated user to suspended (no bypass)", async () => {
    prisma.user.findUnique.mockResolvedValue(target({ status: "deactivated" }));
    await expect(updateInternalUser(managerA, "t1", { status: "suspended" })).rejects.toMatchObject({ status: 403 });
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });
  it("actor with delete permission can move a deactivated user to suspended", async () => {
    prisma.user.findUnique.mockResolvedValue(target({ status: "deactivated" }));
    await expect(updateInternalUser(managerA, "t1", { status: "suspended" }, { canDelete: true })).resolves.toEqual({ id: "t1" });
  });
  it("deactivate sets status deactivated and ends sessions, never deleting the row", async () => {
    await deactivateInternalUser(admin, "t1");
    expect(prisma.user.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { status: "deactivated" } }));
    expect(prisma.session.deleteMany).toHaveBeenCalledWith({ where: { userId: "t1" } });
  });
});

describe("assigning a role with permissions the actor lacks", () => {
  const P1 = "p-held";
  const P2 = "p-not-held";
  const roleWith = (...ids: string[]) => ({ id: ROLE, scope: "own_branch", rolePermissions: ids.map((permissionId) => ({ permissionId })) });

  it("rejects creating a user whose role holds a permission the actor does not hold (403)", async () => {
    prisma.rolePermission.findMany.mockResolvedValue([{ permissionId: P1 }]);
    prisma.role.findUnique.mockResolvedValue(roleWith(P1, P2));
    await expect(createInternalUser(managerA, base)).rejects.toMatchObject({ status: 403 });
    expect(createUserWithPassword).not.toHaveBeenCalled();
  });
  it("allows a role whose permissions are a subset of the actor's", async () => {
    prisma.rolePermission.findMany.mockResolvedValue([{ permissionId: P1 }, { permissionId: P2 }]);
    prisma.role.findUnique.mockResolvedValue(roleWith(P1));
    await expect(createInternalUser(managerA, base)).resolves.toEqual({ id: "new-id" });
  });
  it("lets a super admin assign any role", async () => {
    prisma.role.findUnique.mockResolvedValue({ id: ROLE, scope: "all_branches", rolePermissions: [{ permissionId: P2 }] });
    await expect(createInternalUser(platform, { ...base, userType: "admin", branchId: undefined })).resolves.toEqual({ id: "new-id" });
  });
  it("rejects a role change to a role with permissions the actor does not hold (403)", async () => {
    prisma.user.findUnique.mockResolvedValue(target());
    prisma.rolePermission.findMany.mockResolvedValue([{ permissionId: P1 }]);
    prisma.role.findUnique.mockResolvedValue(roleWith(P2));
    await expect(updateInternalUser(managerA, "t1", { roleId: ROLE })).rejects.toMatchObject({ status: 403 });
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });
});
