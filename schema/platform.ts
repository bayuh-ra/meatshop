import { z } from "zod";
import { emailSchema, passwordSchema, usernameSchema } from "./auth";
import { nameSchema } from "./access";

// LAP IT can suspend or reactivate accounts it manages. Deactivation stays with the shop.
export const clientAdminStatusSchema = z.object({ status: z.enum(["active", "suspended"]) });
export type ClientAdminStatusInput = z.infer<typeof clientAdminStatusSchema>;

// A new LAP IT platform account. They verify their email before they can log in.
export const createSuperAdminSchema = z.object({
  email: emailSchema,
  username: usernameSchema,
  name: nameSchema,
  password: passwordSchema,
});
export type CreateSuperAdminInput = z.infer<typeof createSuperAdminSchema>;

export const profileNameSchema = z.object({ name: nameSchema });
