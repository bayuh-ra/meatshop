import { z } from "zod";
import { emailSchema, passwordSchema, usernameSchema } from "./auth";
import { riderDetailsSchema } from "./rider-details";

export const nameSchema = z.string().trim().min(1, "Required").max(100);

// Super admins can never be created through the API, so only these two types are accepted.
export const internalUserTypeSchema = z.enum(["admin", "branch_staff"]);

export const createInternalUserSchema = z
  .object({
    email: emailSchema,
    username: usernameSchema,
    name: nameSchema,
    password: passwordSchema,
    userType: internalUserTypeSchema,
    roleId: z.string().uuid("Choose a role"),
    branchId: z.string().uuid("Choose a branch").optional(),
    // Needed only for the Rider role; the service checks that.
    rider: riderDetailsSchema.optional(),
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

// ---- Roles, actions and permissions ----

export const idSchema = z.string().uuid("Invalid id");

const descriptionSchema = z.string().trim().max(300).optional();

export const actionSchema = z.object({
  key: z.string().regex(/^[a-z0-9_]{2,40}$/, "Use 2-40 lowercase letters, digits or underscores"),
  name: nameSchema,
  description: descriptionSchema,
});

export const permissionSchema = z.object({
  moduleId: z.string().uuid("Choose a module"),
  actionId: z.string().uuid("Choose an action"),
  description: descriptionSchema,
});

export const roleScopeSchema = z.enum(["platform", "all_branches", "own_branch"]);

export const roleSchema = z.object({
  name: nameSchema,
  description: descriptionSchema,
  scope: roleScopeSchema,
  permissionIds: z.array(z.string().uuid()).max(500),
});

export const updateRoleSchema = roleSchema
  .partial()
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: "Nothing to update" });

// A system role's name and scope are fixed, so editing one sends only these fields.
export const systemRoleEditSchema = roleSchema.pick({ description: true, permissionIds: true });

export type ActionInput = z.infer<typeof actionSchema>;
export type PermissionInput = z.infer<typeof permissionSchema>;
export type RoleInput = z.infer<typeof roleSchema>;
export type UpdateRoleInput = z.infer<typeof updateRoleSchema>;
