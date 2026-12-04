import type { RoleScope } from "../../prisma/generated/enums";
import type { SessionUser } from "../../lib/auth/session";
import { prisma } from "../../lib/db";
import { HttpError } from "../../lib/http";

// platform > all_branches > own_branch
export const SCOPE_RANK: Record<RoleScope, number> = { platform: 3, all_branches: 2, own_branch: 1 };

export function actorRank(actor: SessionUser): number {
  if (actor.userType === "platform_admin") return SCOPE_RANK.platform;
  return actor.roleScope ? SCOPE_RANK[actor.roleScope] : 0;
}

export const THEME_MODULE = "theme";

export const forbidden = (message = "Not allowed") => new HttpError(403, "FORBIDDEN", message);
export const notFound = (what: string) => new HttpError(404, "NOT_FOUND", `${what} not found`);
export const invalid = (field: string, message: string) => new HttpError(400, "VALIDATION", message, { [field]: [message] });

const codeOf = (err: unknown) => (typeof err === "object" && err !== null ? (err as { code?: string }).code : undefined);
export const isUniqueViolation = (err: unknown) => codeOf(err) === "P2002";
export const isForeignKeyViolation = (err: unknown) => codeOf(err) === "P2003";

// Only a platform admin may grant or revoke any theme:* permission.
export function assertCanTouchTheme(actor: SessionUser, moduleKey: string): void {
  if (moduleKey === THEME_MODULE && actor.userType !== "platform_admin") {
    throw forbidden("Only a platform admin can change theme permissions");
  }
}

// Roles, actions and permissions are global lists shared by every branch, so only users whose
// scope covers all branches (super_admin, platform_admin) may change them.
export function assertCanWriteGlobalAccess(actor: SessionUser): void {
  if (actorRank(actor) < SCOPE_RANK.all_branches) throw forbidden("Only an all-branches admin can change roles, actions and permissions");
}

// Ids of the permissions the actor holds themselves (a platform admin holds all).
export async function heldPermissionIds(actor: SessionUser): Promise<Set<string> | "all"> {
  if (actor.userType === "platform_admin") return "all";
  if (!actor.roleId) return new Set();
  const rows = await prisma.rolePermission.findMany({ where: { roleId: actor.roleId }, select: { permissionId: true } });
  return new Set(rows.map((r) => r.permissionId));
}
