// LAP IT's control over the shop's admin accounts (/platform/admins). Callers must already be
// a platform account (requirePlatform).
import { prisma } from "../../lib/db";
import type { ClientAdminStatusInput } from "../../schema/platform";
import { findManagedAccount, setManagedStatus } from "./account-status";

export type ManagedAccountRow = {
  id: string;
  name: string;
  username: string | null;
  email: string;
  status: "active" | "suspended" | "deactivated";
  lastLoginAt: Date | null;
  role: { name: string } | null;
};

export const ACCOUNT_ROW_SELECT = {
  id: true, name: true, username: true, email: true, status: true, lastLoginAt: true, role: { select: { name: true } },
} as const;

export function listClientAdmins(): Promise<ManagedAccountRow[]> {
  return prisma.user.findMany({ where: { userType: "admin" }, select: ACCOUNT_ROW_SELECT, orderBy: { name: "asc" } });
}

export async function setClientAdminStatus(id: string, status: ClientAdminStatusInput["status"]): Promise<{ id: string }> {
  await setManagedStatus(await findManagedAccount(id, "admin"), status);
  return { id };
}

export async function forceLogOutClientAdmin(id: string): Promise<{ ended: number }> {
  await findManagedAccount(id, "admin");
  const { count } = await prisma.session.deleteMany({ where: { userId: id } });
  return { ended: count };
}
