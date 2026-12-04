import { HttpError } from "../http";
import type { SessionUser } from "../auth/session";

export function canAccessBranch(user: SessionUser, branchId: string): boolean {
  if (user.status !== "active") return false;
  if (user.userType === "platform_admin" || user.userType === "super_admin") return true;
  if (user.userType === "branch_staff") return user.branchId !== null && user.branchId === branchId;
  return false;
}

// Prisma `where` fragment limiting a query to the branches the user may see.
export function branchWhere(user: SessionUser): { branchId: string } | Record<string, never> {
  if (user.status !== "active") throw new HttpError(403, "FORBIDDEN", "Not allowed");
  if (user.userType === "platform_admin" || user.userType === "super_admin") return {};
  if (user.userType === "branch_staff" && user.branchId) return { branchId: user.branchId };
  throw new HttpError(403, "FORBIDDEN", "No branch assigned");
}
