/** Where the email-verification link lands (app/email-verified). Relative, so Better Auth's origin check allows it. */
export const VERIFIED_CALLBACK = "/email-verified";

/**
 * Better Auth rate limits, keyed by Better Auth's own endpoint paths (not our page URLs).
 * Keep "/sign-in/username" even though the UI says "Login" — that is the library's path.
 */
export const AUTH_RATE_LIMIT_RULES: Record<string, { window: number; max: number }> = {
  '/sign-in/username': { window: 900, max: 5 },
  '/is-username-available': { window: 60, max: 30 },
  '/request-password-reset': { window: 3600, max: 3 },
  '/send-verification-email': { window: 3600, max: 3 },
};
