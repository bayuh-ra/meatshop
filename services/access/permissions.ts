import type { PermissionInput } from "../../schema/access";
import type { SessionUser } from "../../lib/auth/session";
import { prisma } from "../../lib/db";
import { HttpError } from "../../lib/http";
import { actorRank, assertCanTouchTheme, assertCanWriteGlobalAccess, invalid, isUniqueViolation, notFound, SCOPE_RANK } from "./shared";

// Everything the permissions grid needs: the modules (rows), actions (columns) and existing permissions.
export async function getPermissionGrid() {
  const [modules, actions, permissions] = await Promise.all([
    prisma.module.findMany({ select: { id: true, key: true, name: true }, orderBy: { sortOrder: "asc" } }),
    prisma.action.findMany({ select: { id: true, key: true, name: true }, orderBy: [{ isSystem: "desc" }, { key: "asc" }] }),
    prisma.permission.findMany({ select: { id: true, moduleId: true, actionId: true, description: true } }),
  ]);
  return { modules, actions, permissions };
}

export async function createPermission(actor: SessionUser, input: PermissionInput): Promise<{ id: string }> {
  assertCanWriteGlobalAccess(actor);
  const [module, action] = await Promise.all([
    prisma.module.findUnique({ where: { id: input.moduleId }, select: { id: true } }),
    prisma.action.findUnique({ where: { id: input.actionId }, select: { id: true } }),
  ]);
  if (!module) throw invalid("moduleId", "Module not found");
  if (!action) throw invalid("actionId", "Action not found");
  try {
    const row = await prisma.permission.create({
      data: { moduleId: input.moduleId, actionId: input.actionId, description: input.description || null },
      select: { id: true },
    });
    return { id: row.id };
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, "DUPLICATE", "This permission already exists");
    throw err;
  }
}

// Removes the permission and every role grant of it in one transaction.
export async function deletePermission(actor: SessionUser, id: string): Promise<{ id: string }> {
  assertCanWriteGlobalAccess(actor);
  const permission = await prisma.permission.findUnique({
    where: { id },
    select: { id: true, module: { select: { key: true } }, rolePermissions: { select: { role: { select: { scope: true } } } } },
  });
  if (!permission) throw notFound("Permission");
  assertCanTouchTheme(actor, permission.module.key);
  // Revoking from a wider role than the actor's own would weaken roles they cannot manage.
  const rank = actorRank(actor);
  if (permission.rolePermissions.some((rp) => SCOPE_RANK[rp.role.scope] > rank)) {
    throw new HttpError(403, "FORBIDDEN", "This permission is granted to a role wider than your own");
  }
  await prisma.$transaction(async (tx) => {
    await tx.rolePermission.deleteMany({ where: { permissionId: id } });
    await tx.permission.delete({ where: { id } });
  });
  return { id };
}
