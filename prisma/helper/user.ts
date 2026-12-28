// Database queries for internal users and branches. Rules live in services/access/users.ts.
import type { Prisma } from "../generated/client";
import type { UserStatus, UserType } from "../generated/enums";
import { prisma } from "../../lib/db";

/** Logs the user out everywhere. Call inside the transaction that suspends or deactivates them. */
export function endUserSessions(tx: Prisma.TransactionClient, userId: string) {
  return tx.session.deleteMany({ where: { userId } });
}

const USER_SELECT = {
  id: true,
  email: true,
  name: true,
  userType: true,
  status: true,
  suspendedByPlatform: true,
  roleId: true,
  branchId: true,
  createdAt: true,
  role: { select: { name: true, scope: true } },
  branch: { select: { name: true } },
} as const;

export function findInternalUsers(types: UserType[], branchFilter: Prisma.UserWhereInput) {
  return prisma.user.findMany({ where: { userType: { in: types }, ...branchFilter }, select: USER_SELECT, orderBy: { name: "asc" } });
}

export function findUserForUpdate(id: string) {
  return prisma.user.findUnique({
    where: { id },
    select: { id: true, userType: true, status: true, suspendedByPlatform: true, roleId: true, branchId: true, role: { select: { scope: true } }, rider: { select: { id: true } } },
  });
}

/**
 * Writes the change only if the user still has the values that were checked (so a concurrent
 * edit cannot slip in), and ends their sessions in the same transaction when asked.
 * Returns false when the user changed in between (nothing written).
 */
export function updateUserIfUnchanged(
  id: string,
  expected: { userType: UserType; branchId: string | null; status: UserStatus; roleId: string | null; suspendedByPlatform: boolean },
  data: { name?: string; roleId?: string; branchId?: string; status?: UserStatus; suspendedByPlatform?: boolean },
  endSessions: boolean,
  onConflict: () => Error,
) {
  return prisma.$transaction(async (tx) => {
    const r = await tx.user.updateMany({ where: { id, ...expected }, data });
    if (r.count === 0) throw onConflict();
    if (endSessions) await endUserSessions(tx, id);
  });
}

export function findBranchById(id: string) {
  return prisma.branch.findUnique({ where: { id }, select: { id: true, type: true } });
}

/** Branches for the user form; branch staff see only their own. */
export function findBranchOptions(onlyId?: string | null) {
  return prisma.branch.findMany({ where: { ...(onlyId ? { id: onlyId } : {}) }, select: { id: true, name: true }, orderBy: { name: "asc" } });
}

/** Name, username and role name for the header of the logged-in person. */
export async function findIdentity(id: string, fallbackName: string) {
  const row = await prisma.user.findUnique({
    where: { id },
    select: { name: true, username: true, role: { select: { name: true } } },
  });
  return { name: row?.name ?? fallbackName, username: row?.username ?? null, roleName: row?.role?.name ?? "" };
}
