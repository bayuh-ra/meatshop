import { beforeEach, describe, expect, it, vi } from "vitest";

const { prisma } = vi.hoisted(() => ({ prisma: {
  module: { findUnique: vi.fn(), findMany: vi.fn() },
  action: { findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn(), delete: vi.fn() },
  permission: { findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn(), delete: vi.fn() },
  rolePermission: { findMany: vi.fn(), deleteMany: vi.fn(), createMany: vi.fn() },
  role: { findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn(), deleteMany: vi.fn() },
  $transaction: vi.fn(),
} }));
vi.mock("../../lib/db", () => ({ prisma }));

import { actionSchema, permissionSchema, roleSchema, systemRoleEditSchema, updateRoleSchema } from "../../schema/access";
import { createAction, deleteAction } from "../../services/access/actions";
import { createPermission, deletePermission } from "../../services/access/permissions";
import { createRole, deleteRole, getRoleEditorData, listRoles, updateRole } from "../../services/access/roles";
import type { SessionUser } from "../../lib/auth/session";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [ORDERS, READ, CREATE_ACT, APPROVE, ORDER_DESK, PLATFORM_ROLE, MANAGER, THEME_UPDATE, ORDERS_READ, PERM_X] =
  [id(1), id(2), id(3), id(4), id(5), id(6), id(7), id(8), id(9), id(11)];

const user = (o: Partial<SessionUser>): SessionUser => ({
  id: "actor", email: "a@x.com", userType: "admin", status: "active", roleId: "r-sa", branchId: null, roleScope: "all_branches", ...o,
});
const superAdmin = user({ id: "pa", userType: "super_admin", roleScope: null, roleId: null });
const admin = user({});
const managerA = user({ userType: "branch_staff", roleScope: "own_branch", roleId: "r-mgr", branchId: id(99) });

const roleRow = (o = {}) => ({ id: MANAGER, name: "Branch Manager", scope: "own_branch", isSystem: false, rolePermissions: [], _count: { users: 0 }, ...o });
const p2002 = Object.assign(new Error("dup"), { code: "P2002" });

beforeEach(() => {
  vi.clearAllMocks();
  prisma.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(prisma));
  prisma.module.findUnique.mockResolvedValue({ id: ORDERS });
  prisma.action.findUnique.mockResolvedValue({ id: READ, isSystem: false, _count: { permissions: 0 } });
  prisma.permission.create.mockResolvedValue({ id: PERM_X });
  prisma.action.create.mockResolvedValue({ id: APPROVE });
  prisma.role.findUnique.mockResolvedValue(roleRow());
  prisma.role.create.mockResolvedValue({ id: "new-role" });
  prisma.role.update.mockResolvedValue({});
  prisma.role.deleteMany.mockResolvedValue({ count: 1 });
  prisma.permission.findMany.mockResolvedValue([]);
  prisma.rolePermission.findMany.mockResolvedValue([]);
  prisma.rolePermission.deleteMany.mockResolvedValue({ count: 0 });
  prisma.rolePermission.createMany.mockResolvedValue({ count: 0 });
});

describe("schemas", () => {
  it("rejects an action key with spaces or capitals", () => expect(actionSchema.safeParse({ key: "Approve All", name: "x" }).success).toBe(false));
  it("accepts a lowercase action key", () => expect(actionSchema.safeParse({ key: "approve_all", name: "Approve all" }).success).toBe(true));
  it("rejects a one-character action key", () => expect(actionSchema.safeParse({ key: "a", name: "x" }).success).toBe(false));
  it("requires module and action ids on a permission", () => expect(permissionSchema.safeParse({ moduleId: "x", actionId: READ }).success).toBe(false));
  it("requires a scope on a role", () => expect(roleSchema.safeParse({ name: "R", permissionIds: [] }).success).toBe(false));
  it("accepts a permissions-only system role edit without name or scope", () =>
    expect(systemRoleEditSchema.safeParse({ description: "", permissionIds: [id(9)] }).success).toBe(true));
  it("rejects an empty role update", () => expect(updateRoleSchema.safeParse({}).success).toBe(false));
});

describe("actions", () => {
  it("refuses to delete a system action", async () => {
    prisma.action.findUnique.mockResolvedValue({ id: CREATE_ACT, isSystem: true, _count: { permissions: 19 } });
    await expect(deleteAction(superAdmin, CREATE_ACT)).rejects.toMatchObject({ status: 409, code: "SYSTEM_ACTION" });
    expect(prisma.action.delete).not.toHaveBeenCalled();
  });
  it("refuses to delete an action used by permissions", async () => {
    prisma.action.findUnique.mockResolvedValue({ id: APPROVE, isSystem: false, _count: { permissions: 2 } });
    await expect(deleteAction(superAdmin, APPROVE)).rejects.toMatchObject({ status: 409, code: "ACTION_IN_USE" });
  });
  it("deletes an unused custom action", async () => {
    await deleteAction(superAdmin, READ);
    expect(prisma.action.delete).toHaveBeenCalledWith({ where: { id: READ } });
  });
  it("returns 409 for a duplicate action key", async () => {
    prisma.action.create.mockRejectedValue(p2002);
    await expect(createAction(superAdmin, { key: "approve", name: "Approve" })).rejects.toMatchObject({ status: 409 });
  });
  it("creates custom actions as non-system, recording the creator", async () => {
    await createAction(superAdmin, { key: "approve", name: "Approve" });
    expect(prisma.action.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ isSystem: false, createdById: "pa" }) }));
  });
});

describe("permissions", () => {
  it("refuses a duplicate module + action permission", async () => {
    prisma.permission.create.mockRejectedValue(p2002);
    await expect(createPermission(superAdmin, { moduleId: ORDERS, actionId: READ })).rejects.toMatchObject({ status: 409 });
  });
  it("rejects an unknown module", async () => {
    prisma.module.findUnique.mockResolvedValue(null);
    await expect(createPermission(superAdmin, { moduleId: ORDERS, actionId: READ })).rejects.toMatchObject({ status: 400 });
  });
  it("removes role grants and the permission in one transaction", async () => {
    prisma.permission.findUnique.mockResolvedValue({ id: PERM_X, module: { key: "orders" }, rolePermissions: [{ role: { scope: "own_branch" } }] });
    await deletePermission(admin, PERM_X);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.rolePermission.deleteMany).toHaveBeenCalledWith({ where: { permissionId: PERM_X } });
    expect(prisma.permission.delete).toHaveBeenCalledWith({ where: { id: PERM_X } });
  });
  it("lets only a super admin delete a theme permission", async () => {
    prisma.permission.findUnique.mockResolvedValue({ id: THEME_UPDATE, module: { key: "theme" }, rolePermissions: [] });
    await expect(deletePermission(admin, THEME_UPDATE)).rejects.toMatchObject({ status: 403 });
  });
  it("stops a narrower actor revoking a grant held by a wider role", async () => {
    prisma.permission.findUnique.mockResolvedValue({ id: PERM_X, module: { key: "orders" }, rolePermissions: [{ role: { scope: "platform" } }] });
    await expect(deletePermission(managerA, PERM_X)).rejects.toMatchObject({ status: 403 });
  });
});

describe("roles", () => {
  it("refuses to delete a role still assigned to users", async () => {
    prisma.role.findUnique.mockResolvedValue(roleRow({ id: ORDER_DESK, _count: { users: 3 } }));
    await expect(deleteRole(superAdmin, ORDER_DESK)).rejects.toMatchObject({ status: 409, code: "ROLE_IN_USE" });
  });
  it("refuses to delete a system role", async () => {
    prisma.role.findUnique.mockResolvedValue(roleRow({ isSystem: true }));
    await expect(deleteRole(superAdmin, MANAGER)).rejects.toMatchObject({ status: 409, code: "SYSTEM_ROLE" });
  });
  it("deletes an unused custom role", async () => {
    await deleteRole(superAdmin, MANAGER);
    expect(prisma.role.deleteMany).toHaveBeenCalledWith({ where: { id: MANAGER, isSystem: false, users: { none: {} } } });
  });
  it("returns ROLE_IN_USE when a user is assigned between the check and the delete", async () => {
    prisma.role.findUnique.mockResolvedValueOnce(roleRow()).mockResolvedValueOnce({ _count: { users: 1 } });
    prisma.role.deleteMany.mockResolvedValue({ count: 0 });
    await expect(deleteRole(superAdmin, MANAGER)).rejects.toMatchObject({ status: 409, code: "ROLE_IN_USE" });
  });
  it("refuses to rename a system role", async () => {
    prisma.role.findUnique.mockResolvedValue(roleRow({ id: PLATFORM_ROLE, name: "Super Admin", scope: "platform", isSystem: true }));
    await expect(updateRole(superAdmin, PLATFORM_ROLE, { name: "X" })).rejects.toMatchObject({ status: 409 });
  });
  it("refuses to change a system role's scope", async () => {
    prisma.role.findUnique.mockResolvedValue(roleRow({ isSystem: true }));
    await expect(updateRole(superAdmin, MANAGER, { scope: "all_branches" })).rejects.toMatchObject({ status: 409 });
  });
  it("lets a system role's permissions be edited", async () => {
    prisma.role.findUnique.mockResolvedValue(roleRow({ isSystem: true }));
    prisma.permission.findMany.mockResolvedValue([{ id: ORDERS_READ, module: { key: "orders" } }]);
    await updateRole(superAdmin, MANAGER, { permissionIds: [ORDERS_READ] });
    expect(prisma.rolePermission.createMany).toHaveBeenCalledWith(expect.objectContaining({ data: [expect.objectContaining({ roleId: MANAGER, permissionId: ORDERS_READ, grantedById: "pa" })] }));
  });
  it("lets nobody but a super admin grant theme permissions", async () => {
    prisma.permission.findMany.mockResolvedValue([{ id: THEME_UPDATE, module: { key: "theme" } }]);
    prisma.rolePermission.findMany.mockResolvedValue([{ permissionId: THEME_UPDATE }]);
    await expect(updateRole(admin, MANAGER, { permissionIds: [THEME_UPDATE] })).rejects.toMatchObject({ status: 403 });
    expect(prisma.rolePermission.createMany).not.toHaveBeenCalled();
  });
  it("lets nobody but a super admin revoke theme permissions", async () => {
    prisma.role.findUnique.mockResolvedValue(roleRow({ rolePermissions: [{ permissionId: THEME_UPDATE }] }));
    prisma.permission.findMany.mockResolvedValue([{ id: THEME_UPDATE, module: { key: "theme" } }]);
    await expect(updateRole(admin, MANAGER, { permissionIds: [] })).rejects.toMatchObject({ status: 403 });
  });
  it("stops an actor removing a permission they do not hold", async () => {
    prisma.role.findUnique.mockResolvedValue(roleRow({ rolePermissions: [{ permissionId: ORDERS_READ }] }));
    prisma.permission.findMany.mockResolvedValue([{ id: ORDERS_READ, module: { key: "orders" } }]);
    prisma.rolePermission.findMany.mockResolvedValue([]);
    await expect(updateRole(admin, MANAGER, { permissionIds: [] })).rejects.toMatchObject({ status: 403 });
    expect(prisma.rolePermission.deleteMany).not.toHaveBeenCalled();
  });
  it("lets an actor remove a permission they hold", async () => {
    prisma.role.findUnique.mockResolvedValue(roleRow({ rolePermissions: [{ permissionId: ORDERS_READ }] }));
    prisma.permission.findMany.mockResolvedValue([{ id: ORDERS_READ, module: { key: "orders" } }]);
    prisma.rolePermission.findMany.mockResolvedValue([{ permissionId: ORDERS_READ }]);
    await updateRole(admin, MANAGER, { permissionIds: [] });
    expect(prisma.rolePermission.deleteMany).toHaveBeenCalled();
  });
  it("lets a super admin grant theme permissions", async () => {
    prisma.permission.findMany.mockResolvedValue([{ id: THEME_UPDATE, module: { key: "theme" } }]);
    await updateRole(superAdmin, MANAGER, { permissionIds: [THEME_UPDATE] });
    expect(prisma.rolePermission.createMany).toHaveBeenCalled();
  });
  it("refuses to grant a permission the actor does not hold", async () => {
    prisma.permission.findMany.mockResolvedValue([{ id: ORDERS_READ, module: { key: "orders" } }]);
    prisma.rolePermission.findMany.mockResolvedValue([]);
    await expect(updateRole(admin, MANAGER, { permissionIds: [ORDERS_READ] })).rejects.toMatchObject({ status: 403 });
  });
  it("grants a permission the actor holds", async () => {
    prisma.permission.findMany.mockResolvedValue([{ id: ORDERS_READ, module: { key: "orders" } }]);
    prisma.rolePermission.findMany.mockResolvedValue([{ permissionId: ORDERS_READ }]);
    await updateRole(admin, MANAGER, { permissionIds: [ORDERS_READ] });
    expect(prisma.rolePermission.createMany).toHaveBeenCalled();
  });
  it("rejects unknown permission ids", async () => {
    prisma.permission.findMany.mockResolvedValue([]);
    await expect(updateRole(superAdmin, MANAGER, { permissionIds: [ORDERS_READ] })).rejects.toMatchObject({ status: 400 });
  });
  it("stops an actor editing a role wider than their own", async () => {
    prisma.role.findUnique.mockResolvedValue(roleRow({ scope: "all_branches" }));
    await expect(updateRole(managerA, MANAGER, { description: "x" })).rejects.toMatchObject({ status: 403 });
  });
  it("stops an actor creating a role wider than their own", async () => {
    await expect(createRole(admin, { name: "Big", scope: "platform", permissionIds: [] })).rejects.toMatchObject({ status: 403 });
    expect(prisma.role.create).not.toHaveBeenCalled();
  });
  it("returns 409 for a duplicate role name", async () => {
    prisma.role.create.mockRejectedValue(p2002);
    await expect(createRole(superAdmin, { name: "Dup", scope: "own_branch", permissionIds: [] })).rejects.toMatchObject({ status: 409 });
  });
  it("creates a non-system role with its permissions in one transaction", async () => {
    prisma.permission.findMany.mockResolvedValue([{ id: ORDERS_READ, module: { key: "orders" } }]);
    await createRole(superAdmin, { name: "Packer 2", scope: "own_branch", permissionIds: [ORDERS_READ] });
    expect(prisma.role.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ isSystem: false, createdById: "pa" }) }));
    expect(prisma.rolePermission.createMany).toHaveBeenCalled();
  });
});

describe("listRoles hides the platform owner's role from internal", () => {
  it("drops platform-scoped roles and keeps the shop's own roles", async () => {
    prisma.role.findMany.mockResolvedValue([
      { id: PLATFORM_ROLE, name: "Super Admin", scope: "platform", isSystem: true, _count: { users: 1, rolePermissions: 40 } },
      { id: MANAGER, name: "Branch Manager", scope: "own_branch", isSystem: true, _count: { users: 2, rolePermissions: 5 } },
    ]);
    const roles = await listRoles(admin);
    expect(roles.map((r) => r.scope)).not.toContain("platform");
    expect(roles.map((r) => r.name)).toEqual(["Branch Manager"]);
  });
});

describe("global lists need an all-branches actor", () => {
  const branchStaffWithAll = managerA; // holds roles:* in the real world; scope is still own_branch
  const cases: [string, () => Promise<unknown>][] = [
    ["createRole", () => createRole(branchStaffWithAll, { name: "X", scope: "own_branch", permissionIds: [] } as never)],
    ["updateRole", () => updateRole(branchStaffWithAll, MANAGER, { name: "Y" } as never)],
    ["deleteRole", () => deleteRole(branchStaffWithAll, MANAGER)],
    ["createAction", () => createAction(branchStaffWithAll, { key: "approve", name: "Approve" } as never)],
    ["deleteAction", () => deleteAction(branchStaffWithAll, READ)],
    ["createPermission", () => createPermission(branchStaffWithAll, { moduleId: ORDERS, actionId: READ } as never)],
    ["deletePermission", () => deletePermission(branchStaffWithAll, PERM_X)],
  ];
  it.each(cases)("%s answers 403 for branch staff before touching the database", async (_n, run) => {
    await expect(run()).rejects.toMatchObject({ status: 403 });
    expect(prisma.role.create).not.toHaveBeenCalled();
    expect(prisma.role.update).not.toHaveBeenCalled();
    expect(prisma.role.deleteMany).not.toHaveBeenCalled();
    expect(prisma.action.create).not.toHaveBeenCalled();
    expect(prisma.action.delete).not.toHaveBeenCalled();
    expect(prisma.permission.create).not.toHaveBeenCalled();
    expect(prisma.permission.delete).not.toHaveBeenCalled();
    expect(prisma.role.findUnique).not.toHaveBeenCalled();
  });
});

describe("the shop's system Admin role holds every non-theme permission", () => {
  // The actor's own role is the seeded Admin role (system, all branches); any other role is a plain custom one.
  const actorRoleIs = (role: { isSystem: boolean; scope: string }) =>
    prisma.role.findUnique.mockImplementation(async ({ where }: { where: { id: string } }) =>
      where.id === "r-sa" || where.id === "r-mgr" ? role : roleRow(),
    );

  it("lets it grant a permission created after the seed", async () => {
    actorRoleIs({ isSystem: true, scope: "all_branches" });
    prisma.permission.findMany.mockResolvedValue([{ id: PERM_X, module: { key: "orders" } }]);
    await updateRole(admin, MANAGER, { permissionIds: [PERM_X] });
    expect(prisma.rolePermission.createMany).toHaveBeenCalled();
  });
  it("shows that permission as tickable in the role editor", async () => {
    actorRoleIs({ isSystem: true, scope: "all_branches" });
    prisma.module.findMany.mockResolvedValue([{ id: ORDERS, key: "orders", name: "Orders" }]);
    prisma.action.findMany.mockResolvedValue([]);
    prisma.permission.findMany.mockResolvedValue([{ id: PERM_X, moduleId: ORDERS, actionId: APPROVE }]);
    const data = await getRoleEditorData(admin, null);
    expect(data.grantableIds).toContain(PERM_X);
    expect(data.lockedIds).not.toContain(PERM_X);
  });
  it("still keeps theme permissions for super admins", async () => {
    actorRoleIs({ isSystem: true, scope: "all_branches" });
    prisma.permission.findMany.mockResolvedValue([{ id: THEME_UPDATE, module: { key: "theme" } }]);
    await expect(updateRole(admin, MANAGER, { permissionIds: [THEME_UPDATE] })).rejects.toMatchObject({ status: 403 });
  });
  it("does not extend to a system branch role (Branch Manager)", async () => {
    actorRoleIs({ isSystem: true, scope: "own_branch" });
    prisma.permission.findMany.mockResolvedValue([{ id: PERM_X, module: { key: "orders" } }]);
    await expect(updateRole(managerA, MANAGER, { permissionIds: [PERM_X] })).rejects.toMatchObject({ status: 403 });
    expect(prisma.rolePermission.createMany).not.toHaveBeenCalled();
  });
  it("does not extend to a custom all-branches role", async () => {
    actorRoleIs({ isSystem: false, scope: "all_branches" });
    prisma.permission.findMany.mockResolvedValue([{ id: PERM_X, module: { key: "orders" } }]);
    await expect(updateRole(admin, MANAGER, { permissionIds: [PERM_X] })).rejects.toMatchObject({ status: 403 });
  });
  it("gets each new permission granted to it when the permission is created", async () => {
    prisma.module.findUnique.mockResolvedValue({ id: ORDERS, key: "orders" });
    prisma.role.findMany.mockResolvedValue([{ id: "r-sa" }]);
    await createPermission(admin, { moduleId: ORDERS, actionId: APPROVE });
    expect(prisma.rolePermission.createMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: [{ roleId: "r-sa", permissionId: PERM_X, grantedById: "actor" }] }),
    );
  });
  it("is not given new theme permissions automatically", async () => {
    prisma.module.findUnique.mockResolvedValue({ id: ORDERS, key: "theme" });
    prisma.role.findMany.mockResolvedValue([{ id: "r-sa" }]);
    await createPermission(superAdmin, { moduleId: ORDERS, actionId: APPROVE });
    expect(prisma.rolePermission.createMany).not.toHaveBeenCalled();
  });
});

describe("the Admin role cannot lock itself out of the role screens", () => {
  const ROLES_UPDATE = id(21);
  const ROLES_MOD = id(22);
  const adminRole = (perms: string[]) => ({
    id: "r-sa", name: "Admin", description: null, scope: "all_branches", isSystem: true,
    rolePermissions: perms.map((permissionId) => ({ permissionId })), _count: { users: 1 },
  });

  it("refuses to remove a Roles permission from the Admin role", async () => {
    prisma.role.findUnique.mockResolvedValue(adminRole([ROLES_UPDATE]));
    prisma.permission.findMany.mockResolvedValue([{ id: ROLES_UPDATE, module: { key: "roles" } }]);
    await expect(updateRole(admin, "r-sa", { permissionIds: [] })).rejects.toMatchObject({ status: 403 });
    expect(prisma.rolePermission.deleteMany).not.toHaveBeenCalled();
  });
  it("still lets other permissions be removed from the Admin role", async () => {
    prisma.role.findUnique.mockResolvedValue(adminRole([ORDERS_READ]));
    prisma.permission.findMany.mockResolvedValue([{ id: ORDERS_READ, module: { key: "orders" } }]);
    await updateRole(admin, "r-sa", { permissionIds: [] });
    expect(prisma.rolePermission.deleteMany).toHaveBeenCalled();
  });
  it("still lets a Roles permission be removed from another role", async () => {
    prisma.role.findUnique.mockResolvedValue(roleRow({ rolePermissions: [{ permissionId: ROLES_UPDATE }] }));
    prisma.permission.findMany.mockResolvedValue([{ id: ROLES_UPDATE, module: { key: "roles" } }]);
    await updateRole(superAdmin, MANAGER, { permissionIds: [] });
    expect(prisma.rolePermission.deleteMany).toHaveBeenCalled();
  });
  it("shows the Admin role's Roles boxes as locked in the editor", async () => {
    prisma.role.findUnique.mockResolvedValue(adminRole([ROLES_UPDATE]));
    prisma.module.findMany.mockResolvedValue([{ id: ROLES_MOD, key: "roles", name: "Roles" }]);
    prisma.action.findMany.mockResolvedValue([]);
    prisma.permission.findMany.mockResolvedValue([{ id: ROLES_UPDATE, moduleId: ROLES_MOD, actionId: READ }]);
    const data = await getRoleEditorData(admin, "r-sa");
    expect(data.lockedIds).toContain(ROLES_UPDATE);
  });
  it("refuses to delete a Roles permission", async () => {
    prisma.permission.findUnique.mockResolvedValue({ id: ROLES_UPDATE, module: { key: "roles" }, rolePermissions: [] });
    await expect(deletePermission(admin, ROLES_UPDATE)).rejects.toMatchObject({ status: 409 });
    expect(prisma.permission.delete).not.toHaveBeenCalled();
  });
});
