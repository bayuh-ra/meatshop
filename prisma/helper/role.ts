// Database queries for roles and role grants. Rules live in services/access/roles.ts.
import type { RoleScope } from "../generated/enums";
import { prisma } from "../../lib/db";

export function findRoles() {
  return prisma.role.findMany({
    select: { id: true, name: true, description: true, scope: true, isSystem: true, _count: { select: { users: true, rolePermissions: true } } },
    orderBy: [{ isSystem: "desc" }, { name: "asc" }],
  });
}

/** Roles with one of the given scopes, for the user form's role picker. */
export function findRoleOptions(scopes: RoleScope[]) {
  return prisma.role.findMany({ where: { scope: { in: scopes } }, select: { id: true, name: true, scope: true }, orderBy: { name: "asc" } });
}

export function findRoleForEditor(id: string) {
  return prisma.role.findUnique({
    where: { id },
    select: { id: true, name: true, description: true, scope: true, isSystem: true, rolePermissions: { select: { permissionId: true } } },
  });
}

export function findRoleForUpdate(id: string) {
  return prisma.role.findUnique({
    where: { id },
    select: { id: true, name: true, scope: true, isSystem: true, rolePermissions: { select: { permissionId: true } }, _count: { select: { users: true } } },
  });
}

/** Scope and grants of a role about to be assigned to a user. */
export function findRoleForAssign(id: string) {
  return prisma.role.findUnique({ where: { id }, select: { id: true, name: true, scope: true, rolePermissions: { select: { permissionId: true } } } });
}

export function findRoleForDelete(id: string) {
  return prisma.role.findUnique({ where: { id }, select: { id: true, scope: true, isSystem: true, _count: { select: { users: true } } } });
}

export function countRoleUsers(id: string) {
  return prisma.role.findUnique({ where: { id }, select: { _count: { select: { users: true } } } });
}

/** Whether a role is a system role, and its scope. */
export function findRoleKind(id: string) {
  return prisma.role.findUnique({ where: { id }, select: { isSystem: true, scope: true } });
}

/** Permission ids granted to a role. */
export function findRolePermissionIds(roleId: string) {
  return prisma.rolePermission.findMany({ where: { roleId }, select: { permissionId: true } });
}

/** Creates the role and its grants in one transaction. */
export function insertRoleWithGrants(
  data: { name: string; description: string | null; scope: RoleScope; createdById: string },
  permissionIds: string[],
) {
  return prisma.$transaction(async (tx) => {
    const role = await tx.role.create({ data: { ...data, isSystem: false }, select: { id: true } });
    if (permissionIds.length > 0) {
      await tx.rolePermission.createMany({ data: permissionIds.map((permissionId) => ({ roleId: role.id, permissionId, grantedById: data.createdById })) });
    }
    return { id: role.id };
  });
}

/** Updates the role's fields and adds/removes grants in one transaction. */
export function updateRoleWithGrants(
  id: string,
  data: { name?: string; description?: string | null; scope?: RoleScope },
  change: { added: string[]; removed: string[]; grantedById: string },
) {
  return prisma.$transaction(async (tx) => {
    if (Object.keys(data).length > 0) await tx.role.update({ where: { id }, data });
    if (change.removed.length > 0) await tx.rolePermission.deleteMany({ where: { roleId: id, permissionId: { in: change.removed } } });
    if (change.added.length > 0) {
      await tx.rolePermission.createMany({ data: change.added.map((permissionId) => ({ roleId: id, permissionId, grantedById: change.grantedById })), skipDuplicates: true });
    }
  });
}

/**
 * Deletes a custom role only while no user holds it (atomic: User.role is SetNull, so the
 * database would not stop a user assigned between a check and the delete). Returns the count.
 */
export function removeUnusedCustomRole(id: string) {
  return prisma.role.deleteMany({ where: { id, isSystem: false, users: { none: {} } } });
}
