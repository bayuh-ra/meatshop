// LAP IT's own platform accounts (/platform/super-admins). Callers must already be a platform
// account (requirePlatform). Nobody can change their own status, so at least one stays active.
import { prisma } from "../../lib/db";
import { HttpError } from "../../lib/http";
import { auth } from "../../lib/auth/auth";
import { VERIFIED_CALLBACK } from "../../constants/auth";
import { createUserWithPassword } from "../../lib/auth/create-user";
import type { SessionUser } from "../../lib/auth/session";
import type { CreateSuperAdminInput } from "../../schema/platform";
import { ACCOUNT_ROW_SELECT, type ManagedAccountRow } from "./client-admins";
import { findManagedAccount, setManagedStatus, type ManagedStatus } from "./account-status";

export function listSuperAdmins(): Promise<ManagedAccountRow[]> {
  return prisma.user.findMany({ where: { userType: "super_admin" }, select: ACCOUNT_ROW_SELECT, orderBy: { name: "asc" } });
}

export async function createSuperAdmin(actor: SessionUser, input: CreateSuperAdminInput): Promise<{ id: string }> {
  const role = await prisma.role.findFirst({ where: { name: "Super Admin", scope: "platform" }, select: { id: true } });
  if (!role) throw new HttpError(500, "MISSING_ROLE", "The platform Super Admin role is missing. Run the seed.");

  const { userId } = await createUserWithPassword({ ...input, userType: "super_admin", roleId: role.id, createdById: actor.id });

  // Same as staff: the verification email is the invite. It never contains the password.
  try {
    await auth.api.sendVerificationEmail({ body: { email: input.email, callbackURL: VERIFIED_CALLBACK } });
  } catch (err) {
    console.error("[super-admins] failed to send invite email", err);
  }
  return { id: userId };
}

export async function setSuperAdminStatus(actor: SessionUser, id: string, status: ManagedStatus): Promise<{ id: string }> {
  if (id === actor.id) throw new HttpError(403, "FORBIDDEN", "You cannot change your own status");
  await setManagedStatus(await findManagedAccount(id, "super_admin"), status);
  return { id };
}
