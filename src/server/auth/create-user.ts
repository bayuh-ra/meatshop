import { randomUUID } from "node:crypto";
import type { UserType } from "../../generated/prisma/client";
import { normalizeEmail } from "../../schemas/auth";
import { prisma } from "../db";
import { HttpError } from "../http";
import { hashPassword } from "./password";

export type CreateUserInput = {
  email: string;
  password: string;
  name: string;
  userType: UserType;
  roleId?: string | null;
  branchId?: string | null;
  createdById?: string | null;
  customer?: { firstName: string; lastName: string; mobile: string };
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
          emailVerified: false,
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
    });
  } catch (err) {
    if ((err as { code?: string })?.code === "P2002") {
      throw new HttpError(409, "EMAIL_TAKEN", "An account with this email already exists");
    }
    throw err;
  }

  return { userId };
}
