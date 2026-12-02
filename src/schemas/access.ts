import { z } from "zod";
import { emailSchema, passwordSchema } from "./auth";

const nameSchema = z.string().trim().min(1, "Required").max(100);

// Platform admins can never be created through the API, so only these two types are accepted.
export const internalUserTypeSchema = z.enum(["super_admin", "branch_staff"]);

export const createInternalUserSchema = z
  .object({
    email: emailSchema,
    name: nameSchema,
    password: passwordSchema,
    userType: internalUserTypeSchema,
    roleId: z.string().uuid("Choose a role"),
    branchId: z.string().uuid("Choose a branch").optional(),
  })
  .refine((v) => v.userType !== "branch_staff" || !!v.branchId, {
    message: "A branch is required for branch staff",
    path: ["branchId"],
  });

export const updateInternalUserSchema = z
  .object({
    name: nameSchema.optional(),
    roleId: z.string().uuid("Choose a role").optional(),
    branchId: z.string().uuid("Choose a branch").optional(),
    // "deactivated" is set only by DELETE (users:delete).
    status: z.enum(["active", "suspended"]).optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: "Nothing to update" });

export type CreateInternalUserInput = z.infer<typeof createInternalUserSchema>;
export type UpdateInternalUserInput = z.infer<typeof updateInternalUserSchema>;
