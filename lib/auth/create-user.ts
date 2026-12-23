import { randomUUID } from "node:crypto";
import type { UserType, VehicleType } from "../../prisma/generated/client";
import { normalizeEmail, normalizeUsername } from "../../schema/auth";
import { prisma } from "../db";
import { HttpError } from "../http";
import { hashPassword } from "./password";

export type CreateUserInput = {
  email: string;
  /** Login name. Stored lowercase; the database refuses duplicates and bad formats. */
  username: string;
  password: string;
  name: string;
  userType: UserType;
  roleId?: string | null;
  branchId?: string | null;
  createdById?: string | null;
  /** Only the seed sets this (the super admin has no inbox to verify). Everyone else verifies by email. */
  emailVerified?: boolean;
  customer?: { firstName: string; lastName: string; mobile: string };
  /** Also adds the riders row (offline), so a rider login never exists without one. */
  rider?: { vehicle: VehicleType; plateNo: string; phone: string | null; navApp: string | null };
};

export async function createUserWithPassword(input: CreateUserInput): Promise<{ userId: string }> {
  const userId = randomUUID();
  const passwordHash = await hashPassword(input.password);

  try {
    await prisma.$transaction(async (tx) => {
      await tx.user.create({
        data: {
          id: userId,
          email: normalizeEmail(input.email),
          username: normalizeUsername(input.username),
          emailVerified: input.emailVerified ?? false,
          name: input.name,
          userType: input.userType,
          roleId: input.roleId ?? null,
          branchId: input.branchId ?? null,
          createdById: input.createdById ?? null,
          status: "active",
        },
      });
      await tx.account.create({
        data: { userId, providerId: "credential", accountId: userId, password: passwordHash },
      });
      if (input.customer) {
        await tx.customer.create({ data: { userId, ...input.customer } });
      }
      if (input.rider) {
        await tx.rider.create({ data: { userId, status: "offline", ...input.rider } });
      }
    });
  } catch (err) {
    if ((err as { code?: string })?.code === "P2002") {
      if (isUsernameConflict(err)) throw new HttpError(409, "USERNAME_TAKEN", "This username is already taken");
      throw new HttpError(409, "EMAIL_TAKEN", "An account with this email already exists");
    }
    throw err;
  }

  return { userId };
}

/** A unique-constraint error names the column it hit; with the pg adapter that sits inside err.meta. */
function isUsernameConflict(err: unknown): boolean {
  return JSON.stringify((err as { meta?: unknown }).meta ?? {}).includes("username");
}
