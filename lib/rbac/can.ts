import { cache } from "react";
import { prisma } from "../db";
import { HttpError } from "../http";
import { requireInternal, type SessionUser } from "../auth/session";
import { hasPermission, permissionKey } from "./permissions";

// Loads a role's permission keys once per request.
const loadGranted = cache(async (roleId: string): Promise<ReadonlySet<string>> => {
  const rows = await prisma.rolePermission.findMany({
    where: { roleId },
    select: { permission: { select: { module: { select: { key: true } }, action: { select: { key: true } } } } },
  });
  return new Set(rows.map((r) => permissionKey(r.permission.module.key, r.permission.action.key)));
});

// Role scope must match the user type, so a branch staff member cannot gain
// global permissions by being assigned an all-branches or platform role.
function scopeMatches(user: SessionUser): boolean {
  if (user.userType === "super_admin") return true;
  if (user.userType === "admin") return user.roleScope === "all_branches";
  if (user.userType === "branch_staff") return user.roleScope === "own_branch";
  return false;
}

export async function can(user: SessionUser, moduleKey: string, actionKey: string): Promise<boolean> {
  if (!scopeMatches(user)) return false;
  const granted = user.roleId ? await loadGranted(user.roleId) : new Set<string>();
  return hasPermission(user, granted, moduleKey, actionKey);
}

/** Every permission key the user really holds. Same rules as can(); used to build the staff menu. */
export async function permissionsOf(user: SessionUser): Promise<string[]> {
  if (!user.roleId || !scopeMatches(user)) return [];
  return [...(await loadGranted(user.roleId))];
}

// Shop admin APIs only: customers and LAP IT's platform account are refused before any permission check.
export async function requirePermission(moduleKey: string, actionKey: string): Promise<SessionUser> {
  const user = await requireInternal();
  if (!(await can(user, moduleKey, actionKey))) throw new HttpError(403, "FORBIDDEN", "Not allowed");
  return user;
}
