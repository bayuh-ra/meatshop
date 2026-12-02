import { cache } from "react";
import { prisma } from "../db";
import { HttpError } from "../http";
import { requireUser, type SessionUser } from "../auth/session";
import { hasPermission, permissionKey } from "./permissions";

// Loads a role's permission keys once per request.
const loadGranted = cache(async (roleId: string): Promise<ReadonlySet<string>> => {
  const rows = await prisma.rolePermission.findMany({
    where: { roleId },
    select: { permission: { select: { module: { select: { key: true } }, action: { select: { key: true } } } } },
  });
  return new Set(rows.map((r) => permissionKey(r.permission.module.key, r.permission.action.key)));
});

export async function can(user: SessionUser, moduleKey: string, actionKey: string): Promise<boolean> {
  const granted = user.roleId ? await loadGranted(user.roleId) : new Set<string>();
  return hasPermission(user, granted, moduleKey, actionKey);
}

export async function requirePermission(moduleKey: string, actionKey: string): Promise<SessionUser> {
  const user = await requireUser();
  if (!(await can(user, moduleKey, actionKey))) throw new HttpError(403, "FORBIDDEN", "Not allowed");
  return user;
}
