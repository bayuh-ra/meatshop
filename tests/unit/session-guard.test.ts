import { describe, expect, it } from "vitest";
import { getIP } from "better-auth/api";
import { assertUserActive, NOT_ACTIVE_MESSAGE, TRUSTED_PROXIES } from "../../src/server/auth/session-guard";
import { clientIp } from "../../src/server/client-ip";

describe("assertUserActive", () => {
  it("allows an active user", () => expect(() => assertUserActive({ status: "active" })).not.toThrow());
  it.each(["suspended", "deactivated"])("rejects a %s user with the clear message", (status) => {
    expect(() => assertUserActive({ status })).toThrow(NOT_ACTIVE_MESSAGE);
  });
  it("rejects a missing user", () => expect(() => assertUserActive(null)).toThrow(NOT_ACTIVE_MESSAGE));
});

describe("Better Auth client IP matches our own rule", () => {
  const options = { advanced: { ipAddress: { ipAddressHeaders: ["x-forwarded-for", "x-real-ip"], trustedProxies: TRUSTED_PROXIES } } };
  const ipFor = (h: Record<string, string>) => getIP(new Headers(h), options as never);

  it.each([
    [{ "x-forwarded-for": "203.0.113.9" }],
    [{ "x-forwarded-for": "1.1.1.1, 203.0.113.9" }],
    [{ "x-forwarded-for": "1.1.1.1, 2.2.2.2, 203.0.113.9" }],
    [{ "x-real-ip": "203.0.113.9" }],
  ])("%j resolves to the right-most address, like clientIp()", (h) => {
    expect(ipFor(h)).toBe("203.0.113.9");
    expect(clientIp(new Headers(h))).toBe("203.0.113.9");
  });

  it("a client-supplied extra X-Forwarded-For value does not collapse buckets", () => {
    expect(ipFor({ "x-forwarded-for": "9.9.9.9, 203.0.113.9" })).not.toBe(ipFor({ "x-forwarded-for": "9.9.9.9, 203.0.113.10" }));
  });
});
