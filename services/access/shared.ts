import type { RoleScope } from "../../prisma/generated/enums";
import type { SessionUser } from "../../lib/auth/session";
import { findRoleKind, findRolePermissionIds } from "../../prisma/helper/role";
import { findPermissionIdsExceptModule } from "../../prisma/helper/permission";
import { HttpError } from "../../lib/http";

// platform > all_branches > own_branch
export const SCOPE_RANK: Record<RoleScope, number> = { platform: 3, all_branches: 2, own_branch: 1 };

export function actorRank(actor: SessionUser): number {
  if (actor.userType === "super_admin") return SCOPE_RANK.platform;
  return actor.roleScope ? SCOPE_RANK[actor.roleScope] : 0;
}

export const THEME_MODULE = "theme";
// Needed to open and change the role screens, so the Admin role always keeps them.
export const ROLES_MODULE = "roles";

export const forbidden = (message = "Not allowed") => new HttpError(403, "FORBIDDEN", message);
export const notFound = (what: string) => new HttpError(404, "NOT_FOUND", `${what} not found`);
export const invalid = (field: string, message: string) => new HttpError(400, "VALIDATION", message, { [field]: [message] });

const codeOf = (err: unknown) => (typeof err === "object" && err !== null ? (err as { code?: string }).code : undefined);
export const isUniqueViolation = (err: unknown) => codeOf(err) === "P2002";
export const isForeignKeyViolation = (err: unknown) => codeOf(err) === "P2003";
export const isRecordNotFound = (err: unknown) => codeOf(err) === "P2025";

// Only a super admin may grant or revoke any theme:* permission.
export function assertCanTouchTheme(actor: SessionUser, moduleKey: string): void {
  if (moduleKey === THEME_MODULE && actor.userType !== "super_admin") {
    throw forbidden("Only a super admin can change theme permissions");
  }
}

// Roles, actions and permissions are global lists shared by every branch, so only users whose
// scope covers all branches (admin, super_admin) may change them.
export function assertCanWriteGlobalAccess(actor: SessionUser): void {
  if (actorRank(actor) < SCOPE_RANK.all_branches) throw forbidden("Only an all-branches admin can change roles, actions and permissions");
}

// The shop's own Admin role is the seeded system role covering all branches.
export function isShopAdmin(role: { isSystem: boolean; scope: RoleScope }): boolean {
  return role.isSystem && role.scope === "all_branches";
}

async function isShopAdminRole(roleId: string): Promise<boolean> {
  const role = await findRoleKind(roleId);
  return !!role && isShopAdmin(role);
}

// Ids of the permissions the actor holds themselves. A super admin holds all; the shop's Admin role
// holds every non-theme permission, including ones added after the seed, so new permissions can be granted.
export async function heldPermissionIds(actor: SessionUser): Promise<Set<string> | "all"> {
  if (actor.userType === "super_admin") return "all";
  if (!actor.roleId) return new Set();
  if (actor.roleScope === "all_branches" && (await isShopAdminRole(actor.roleId))) {
    const rows = await findPermissionIdsExceptModule(THEME_MODULE);
    return new Set(rows.map((r) => r.id));
  }
  const rows = await findRolePermissionIds(actor.roleId);
  return new Set(rows.map((r) => r.permissionId));
}
