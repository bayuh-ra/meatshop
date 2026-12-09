// Database queries for modules and permissions. Rules live in services/access/permissions.ts.
import { prisma } from "../../lib/db";

/** Id, key and name of every module in menu order (grid rows). */
export function findModuleOptions() {
  return prisma.module.findMany({ select: { id: true, key: true, name: true }, orderBy: { sortOrder: "asc" } });
}

export function findModuleById(id: string) {
  return prisma.module.findUnique({ where: { id }, select: { id: true, key: true } });
}

export function findPermissions() {
  return prisma.permission.findMany({ select: { id: true, moduleId: true, actionId: true, description: true } });
}

/** Every permission's module and action (no description), for the role editor. */
export function findPermissionCells() {
  return prisma.permission.findMany({ select: { id: true, moduleId: true, actionId: true } });
}

/** Module key of each given permission (unknown ids are simply missing). */
export function findPermissionModules(ids: string[]) {
  return prisma.permission.findMany({ where: { id: { in: ids } }, select: { id: true, module: { select: { key: true } } } });
}

export function findPermissionForDelete(id: string) {
  return prisma.permission.findUnique({
    where: { id },
    select: { id: true, module: { select: { key: true } }, rolePermissions: { select: { role: { select: { scope: true } } } } },
  });
}

export function insertPermission(data: { moduleId: string; actionId: string; description: string | null }) {
  return prisma.permission.create({ data, select: { id: true } });
}

/** Ids of every permission outside the given module. */
export function findPermissionIdsExceptModule(moduleKey: string) {
  return prisma.permission.findMany({ where: { module: { key: { not: moduleKey } } }, select: { id: true } });
}

/** Creates the permission and grants it to the shop's system Admin role(s), in one transaction. */
export function insertPermissionForShopAdmins(data: { moduleId: string; actionId: string; description: string | null }, grantedById: string) {
  return prisma.$transaction(async (tx) => {
    const row = await tx.permission.create({ data, select: { id: true } });
    const roles = await tx.role.findMany({ where: { isSystem: true, scope: "all_branches" }, select: { id: true } });
    if (roles.length > 0) {
      await tx.rolePermission.createMany({ data: roles.map((r) => ({ roleId: r.id, permissionId: row.id, grantedById })), skipDuplicates: true });
    }
    return row;
  });
}

/** Removes the permission and every role grant of it in one transaction. */
export function removePermissionWithGrants(id: string) {
  return prisma.$transaction(async (tx) => {
    await tx.rolePermission.deleteMany({ where: { permissionId: id } });
    await tx.permission.delete({ where: { id } });
  });
}
