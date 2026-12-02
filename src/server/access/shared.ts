import type { RoleScope } from "../../generated/prisma/enums";
import type { SessionUser } from "../auth/session";
import { HttpError } from "../http";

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
