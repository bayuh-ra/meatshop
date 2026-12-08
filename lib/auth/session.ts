import { cache } from "react";
import { headers } from "next/headers";
import type { RoleScope, UserStatus, UserType } from "../../prisma/generated/enums";
import { prisma } from "../db";
import { HttpError } from "../http";
import { auth } from "./auth";

export type SessionUser = {
  id: string;
  email: string;
  userType: UserType;
  status: UserStatus;
  roleId: string | null;
  branchId: string | null;
  roleScope: RoleScope | null;
};

// Reads the session cookie, then reloads the user row on every call so a suspension,
// role change or branch change applies on the next request. Cached per request only.
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) return null;

  const row = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true,
      email: true,
      userType: true,
      status: true,
      roleId: true,
      branchId: true,
      role: { select: { scope: true } },
    },
  });
  // Suspended/deactivated users are treated as signed out everywhere.
  if (!row || row.status !== "active") return null;

  return {
    id: row.id,
    email: row.email,
    userType: row.userType,
    status: row.status,
    roleId: row.roleId,
    branchId: row.branchId,
    roleScope: row.role?.scope ?? null,
  };
});

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new HttpError(401, "UNAUTHENTICATED", "Login required");
  return user;
}

/** The meat shop's staff (admin and branch staff). Customers and LAP IT's platform account are refused. */
export async function requireInternal(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.userType === "customer") throw new HttpError(403, "FORBIDDEN", "Not allowed");
  if (user.userType === "super_admin") {
    throw new HttpError(403, "PLATFORM_ACCOUNT", "LAP IT platform accounts use /platform, not the shop's staff area");
  }
  return user;
}

/** LAP IT's platform console (/platform). Only the super_admin account type gets in. */
export async function requirePlatform(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.userType !== "super_admin") throw new HttpError(403, "FORBIDDEN", "Not allowed");
  return user;
}

export async function requireCustomer(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.userType !== "customer") throw new HttpError(403, "FORBIDDEN", "Not allowed");
  return user;
}
