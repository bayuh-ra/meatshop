import { createElement } from "react";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { username } from "better-auth/plugins";
import { AUTH_RATE_LIMIT_RULES } from "../../constants/auth";
import { USERNAME_MAX, USERNAME_MIN, USERNAME_PATTERN } from "../../schema/auth";
import { env } from "../env";
import PasswordReset from "../../components/email/password-reset";
import { prisma } from "../db";
import { sendEmail } from "../email/send";
import { assertUserActive, TRUSTED_PROXIES } from "./session-guard";
import { hashPassword, verifyPassword } from "./password";
import { sendVerificationEmailFor } from "./verification-email";

// Google sign-in is intentionally not configured (no socialProviders).
export const auth = betterAuth({
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    // Login is refused (403 EMAIL_NOT_VERIFIED) until the user clicks the link in their email.
    requireEmailVerification: true,
    password: {
      hash: hashPassword,
      verify: ({ hash, password }) => verifyPassword(hash, password),
    },
    resetPasswordTokenExpiresIn: 3600,
    revokeSessionsOnPasswordReset: true,
    // Never throw: a failure here would make existing emails answer differently from unknown ones.
    sendResetPassword: async ({ user, url }) => {
      try {
        await sendEmail({
          to: user.email,
          subject: "Reset your password",
          react: createElement(PasswordReset, { url }),
        });
      } catch (err) {
        console.error("[auth] failed to send password reset email", err);
      }
    },
  },
  emailVerification: {
    sendVerificationEmail: sendVerificationEmailFor,
    // An unverified login attempt sends a fresh link (capped by the login rate limit).
    sendOnSignIn: true,
    autoSignInAfterVerification: true,
    expiresIn: 86400,
  },
  // Accounts are created server-side by createUserWithPassword, never via the public endpoint.
  // Login is username + password only (staff and customers); email is for verification and password reset.
  disabledPaths: ["/sign-up/email", "/sign-in/email"],
  session: { expiresIn: 604800, updateAge: 86400 },
  rateLimit: {
    enabled: true,
    storage: "database",
    customRules: AUTH_RATE_LIMIT_RULES,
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
  databaseHooks: {
    session: {
      create: {
        // Suspended and deactivated users never get a session.
        before: async (session) => {
          const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { status: true } });
          assertUserActive(user);
        },
        after: async (session) => {
          await prisma.user.update({ where: { id: session.userId }, data: { lastLoginAt: new Date() } });
        },
      },
    },
  },
  advanced: {
    database: { generateId: () => crypto.randomUUID() },
    useSecureCookies: process.env.NODE_ENV === "production",
    // Same client-IP rule as lib/client-ip.ts: the right-most X-Forwarded-For entry.
    ipAddress: { ipAddressHeaders: ["x-forwarded-for", "x-real-ip"], trustedProxies: TRUSTED_PROXIES },
  },
  plugins: [
    // Same rules as schema/auth.ts usernameSchema. Usernames are lowercased before they are checked.
    username({
      minUsernameLength: USERNAME_MIN,
      maxUsernameLength: USERNAME_MAX,
      usernameValidator: (name) => USERNAME_PATTERN.test(name),
      validationOrder: { username: "post-normalization" },
      displayUsername: false,
    }),
    nextCookies(),
  ],
});
