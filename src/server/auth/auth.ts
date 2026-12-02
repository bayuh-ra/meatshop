import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { env } from "../../env";
import { prisma } from "../db";
import { hashPassword, verifyPassword } from "./password";

// Google sign-in is intentionally not configured (no socialProviders).
export const auth = betterAuth({
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    password: {
      hash: hashPassword,
      verify: ({ hash, password }) => verifyPassword(hash, password),
    },
    resetPasswordTokenExpiresIn: 3600,
    // Task 5 wires the real email sender.
    sendResetPassword: async () => {
      throw new Error("Password reset email is not configured yet");
    },
  },
  // Accounts are created server-side by createUserWithPassword, never via the public endpoint.
  disabledPaths: ["/sign-up/email"],
  session: { expiresIn: 604800, updateAge: 86400 },
  rateLimit: {
    enabled: true,
    storage: "database",
    customRules: {
      "/sign-in/email": { window: 900, max: 5 },
      "/request-password-reset": { window: 3600, max: 3 },
    },
  },
  user: {
    modelName: "user",
    additionalFields: {
      userType: { type: "string", required: true, input: false, defaultValue: "customer" },
      roleId: { type: "string", required: false, input: false },
      branchId: { type: "string", required: false, input: false },
      status: { type: "string", required: true, input: false, defaultValue: "active" },
    },
  },
  advanced: { database: { generateId: () => crypto.randomUUID() } },
  plugins: [nextCookies()],
});
