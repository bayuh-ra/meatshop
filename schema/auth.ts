import { z } from "zod";

export const normalizeEmail = (s: string): string => s.trim().toLowerCase();

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.string().email("Enter a valid email address").max(254));

export const USERNAME_MIN = 4;
export const USERNAME_MAX = 20;
export const USERNAME_PATTERN = /^[a-z][a-z0-9._]*$/;
export const normalizeUsername = (s: string): string => s.trim().toLowerCase();

// Login name for staff and customers. Stored lowercase, so "Juan" and "juan" are the same username.
export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(
    z
      .string()
      .min(USERNAME_MIN, `Username must be at least ${USERNAME_MIN} characters`)
      .max(USERNAME_MAX, `Username must be at most ${USERNAME_MAX} characters`)
      .regex(USERNAME_PATTERN, "Use lowercase letters, numbers, . or _, starting with a letter"),
  );

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password must be at most 128 characters");

// Accepts 09XXXXXXXXX or +639XXXXXXXXX (spaces and dashes allowed); outputs +639XXXXXXXXX.
export const phMobileSchema = z
  .string()
  .transform((s) => s.replace(/[\s-]/g, ""))
  .pipe(z.string().regex(/^(09\d{9}|\+639\d{9})$/, "Enter a valid PH mobile number"))
  .transform((s) => (s.startsWith("09") ? `+63${s.slice(1)}` : s));

const nameSchema = z.string().trim().min(1, "Required").max(100);

export const registerSchema = z
  .object({
    email: emailSchema,
    username: usernameSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
    firstName: nameSchema,
    lastName: nameSchema,
    mobile: phMobileSchema,
    acceptedTerms: z.literal(true, { message: "You must accept the Terms and Privacy Policy" }),
  })
  .refine((v) => v.password === v.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const loginSchema = z.object({
  username: usernameSchema,
  password: z.string().min(1, "Enter your password"),
});

export const forgotPasswordSchema = z.object({ email: emailSchema });

export const resetPasswordSchema = z
  .object({
    token: z.string().min(1),
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;

// Logged-in password change (the server checks currentPassword). Other sessions end afterwards.
export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password"),
    newPassword: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((v) => v.newPassword === v.confirmPassword, { message: "Passwords do not match", path: ["confirmPassword"] })
  .refine((v) => v.newPassword !== v.currentPassword, { message: "Choose a password different from your current one", path: ["newPassword"] });
