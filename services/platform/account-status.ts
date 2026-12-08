// Suspend / reactivate for accounts LAP IT manages from /platform. Suspending ends the
// person's sessions in the same transaction, so it applies at once.
import type { UserType } from "../../prisma/generated/enums";
import { HttpError } from "../../lib/http";
import { findUserForUpdate, updateUserIfUnchanged } from "../../prisma/helper/user";

export type ManagedStatus = "active" | "suspended";

export async function findManagedAccount(id: string, userType: UserType) {
  const target = await findUserForUpdate(id);
  if (!target || target.userType !== userType) throw new HttpError(404, "NOT_FOUND", "Account not found");
  return target;
}

export async function setManagedStatus(target: NonNullable<Awaited<ReturnType<typeof findUserForUpdate>>>, status: ManagedStatus) {
  if (target.status === "deactivated") throw new HttpError(409, "CONFLICT", "This account was deactivated");
  if (target.status === status) return;
  await updateUserIfUnchanged(
    target.id,
    { userType: target.userType, branchId: target.branchId, status: target.status, roleId: target.roleId },
    { status },
    status === "suspended",
    () => new HttpError(409, "CONFLICT", "The account changed in the meantime. Reload and try again."),
  );
}
