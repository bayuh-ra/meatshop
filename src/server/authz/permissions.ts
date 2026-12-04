import type { UserStatus, UserType } from "../../generated/prisma/enums";

export type PermissionSubject = { userType: UserType; status: UserStatus };

export function permissionKey(moduleKey: string, actionKey: string): string {
  return `${moduleKey}:${actionKey}`;
}

// Pure decision: customers never hold staff permissions, inactive users hold none,
// platform admins hold everything (including actions added later), others need an explicit grant.
export function hasPermission(
  user: PermissionSubject,
  granted: ReadonlySet<string>,
  moduleKey: string,
  actionKey: string,
): boolean {
  if (user.userType === "customer") return false;
  if (user.status !== "active") return false;
  if (user.userType === "platform_admin") return true;
  return granted.has(permissionKey(moduleKey, actionKey));
}
