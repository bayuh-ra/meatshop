import type { PermissionInput } from "../../schema/access";
import type { SessionUser } from "../../lib/auth/session";
import { findActionById, findActionOptions } from "../../prisma/helper/action";
import { findModuleById, findModuleOptions, findPermissionForDelete, findPermissions, insertPermission, insertPermissionForShopAdmins, removePermissionWithGrants } from "../../prisma/helper/permission";
import { HttpError } from "../../lib/http";
import { actorRank, assertCanTouchTheme, assertCanWriteGlobalAccess, invalid, isUniqueViolation, notFound, ROLES_MODULE, SCOPE_RANK, THEME_MODULE } from "./shared";

// Everything the permissions grid needs: the modules (rows), actions (columns) and existing permissions.
export async function getPermissionGrid() {
  const [modules, actions, permissions] = await Promise.all([
    findModuleOptions(),
    findActionOptions(),
    findPermissions(),
  ]);
  return { modules, actions, permissions };
}

export async function createPermission(actor: SessionUser, input: PermissionInput): Promise<{ id: string }> {
  assertCanWriteGlobalAccess(actor);
  const [module, action] = await Promise.all([
    findModuleById(input.moduleId),
    findActionById(input.actionId),
  ]);
  if (!module) throw invalid("moduleId", "Module not found");
  if (!action) throw invalid("actionId", "Action not found");
  try {
    const data = { moduleId: input.moduleId, actionId: input.actionId, description: input.description || null };
    // The shop's Admin role holds every non-theme permission, so it gets new ones straight away.
    const row = module.key === THEME_MODULE ? await insertPermission(data) : await insertPermissionForShopAdmins(data, actor.id);
    return { id: row.id };
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, "DUPLICATE", "This permission already exists");
    throw err;
  }
}

// Removes the permission and every role grant of it in one transaction.
export async function deletePermission(actor: SessionUser, id: string): Promise<{ id: string }> {
  assertCanWriteGlobalAccess(actor);
  const permission = await findPermissionForDelete(id);
  if (!permission) throw notFound("Permission");
  // Without them nobody could open the role screens again.
  if (permission.module.key === ROLES_MODULE) throw new HttpError(409, "PROTECTED_PERMISSION", "Roles permissions cannot be deleted");
  assertCanTouchTheme(actor, permission.module.key);
  // Revoking from a wider role than the actor's own would weaken roles they cannot manage.
  const rank = actorRank(actor);
  if (permission.rolePermissions.some((rp) => SCOPE_RANK[rp.role.scope] > rank)) {
    throw new HttpError(403, "FORBIDDEN", "This permission is granted to a role wider than your own");
  }
  await removePermissionWithGrants(id);
  return { id };
}
