import { APIError } from "better-auth/api";

export const NOT_ACTIVE_MESSAGE = "This account is suspended. Contact your admin.";

// Rejects a sign-in for any user whose status is not "active" (suspended or deactivated).
export function assertUserActive(user: { status: string } | null): void {
  if (!user || user.status !== "active") {
    throw new APIError("FORBIDDEN", { message: NOT_ACTIVE_MESSAGE, code: "ACCOUNT_NOT_ACTIVE" });
  }
}

// Better Auth reads the client IP from X-Forwarded-For. Our deployment has one reverse proxy
// that APPENDS the connecting address (controller ruling R8; see src/server/client-ip.ts), so
// the right-most entry is the real client. Better Auth only picks the right-most entry when
// it is given at least one trusted proxy range, so we pass a range that no real client uses
// (0.0.0.0/32): nothing is stripped, the right-most entry is used, and extra values a client
// puts in the left of the header are ignored. Without this, any multi-value header gave a null
// IP and one shared rate-limit bucket for everybody.
export const TRUSTED_PROXIES = ["0.0.0.0/32"];
