// Suspend / reactivate for accounts LAP IT manages from /platform. Suspending marks the account
// as suspended by LAP IT (the shop cannot undo it) and ends its sessions in the same transaction.
import type { UserType } from "../../prisma/generated/enums";
import { HttpError } from "../../lib/http";
import { findUserForUpdate, updateUserIfUnchanged } from "../../prisma/helper/user";

export type ManagedStatus = "active" | "suspended";
type Target = NonNullable<Awaited<ReturnType<typeof findUserForUpdate>>>;

export async function findManagedAccount(id: string, userType: UserType): Promise<Target> {
  const target = await findUserForUpdate(id);
  if (!target || target.userType !== userType) throw new HttpError(404, "NOT_FOUND", "Account not found");
  return target;
}

export async function setManagedStatus(target: Target, status: ManagedStatus): Promise<void> {
  if (target.status === "deactivated") throw new HttpError(409, "CONFLICT", "This account was deactivated");
  const locked = status === "suspended";
  // A shop-suspended account still gets the LAP IT lock, so only an exact match is a no-op.
  if (target.status === status && target.suspendedByPlatform === locked) return;
  await updateUserIfUnchanged(
    target.id,
    { userType: target.userType, branchId: target.branchId, status: target.status, roleId: target.roleId, suspendedByPlatform: target.suspendedByPlatform },
    { status, suspendedByPlatform: locked },
    locked,
    () => new HttpError(409, "CONFLICT", "The account changed in the meantime. Reload and try again."),
  );
}
