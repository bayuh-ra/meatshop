import { describe, expect, it } from "vitest";
import { parseEnv } from "../../src/env";

const valid = {
  DATABASE_URL: "postgresql://user:pass@localhost:5432/db",
  DIRECT_URL: "postgresql://user:pass@localhost:5432/db",
  BETTER_AUTH_SECRET: "a".repeat(32),
  BETTER_AUTH_URL: "http://localhost:3100",
  PLATFORM_ADMIN_EMAIL: "admin@example.com",
  PLATFORM_ADMIN_PASSWORD: "a-long-password-123",
  EMAIL_FROM: "Meat Shop <no-reply@localhost>",
  RESEND_API_KEY: "re_test",
};

describe("parseEnv", () => {
  it("accepts a valid environment", () => {
    expect(parseEnv(valid).BETTER_AUTH_URL).toBe("http://localhost:3100");
  });
  it("rejects a missing DATABASE_URL", () => {
    expect(() => parseEnv({ ...valid, DATABASE_URL: undefined })).toThrow();
  });
  it("rejects a BETTER_AUTH_SECRET shorter than 32 characters", () => {
    expect(() => parseEnv({ ...valid, BETTER_AUTH_SECRET: "short" })).toThrow();
  });
  it("allows RESEND_API_KEY to be empty in development", () => {
    expect(parseEnv({ ...valid, RESEND_API_KEY: undefined }).RESEND_API_KEY).toBeUndefined();
  });
  it("defaults EMAIL_FROM", () => {
    expect(parseEnv({ ...valid, EMAIL_FROM: undefined }).EMAIL_FROM).toBe("Meat Shop <no-reply@localhost>");
  });
  it("allows platform admin credentials to be absent at runtime", () => {
    const env = parseEnv({ ...valid, PLATFORM_ADMIN_EMAIL: undefined, PLATFORM_ADMIN_PASSWORD: undefined });
    expect(env.PLATFORM_ADMIN_EMAIL).toBeUndefined();
  });
  it("rejects a PLATFORM_ADMIN_PASSWORD shorter than 12 characters", () => {
    expect(() => parseEnv({ ...valid, PLATFORM_ADMIN_PASSWORD: "short" })).toThrow();
  });
});

describe("Google sign-in flags", () => {
  it("default to false", () => {
    const e = parseEnv(valid);
    expect(e.GOOGLE_SIGNIN_ENABLED).toBe(false);
    expect(e.NEXT_PUBLIC_GOOGLE_SIGNIN_ENABLED).toBe(false);
  });
  it("parse true/false strings", () => {
    expect(parseEnv({ ...valid, GOOGLE_SIGNIN_ENABLED: "true" }).GOOGLE_SIGNIN_ENABLED).toBe(true);
    expect(parseEnv({ ...valid, GOOGLE_SIGNIN_ENABLED: "" }).GOOGLE_SIGNIN_ENABLED).toBe(false);
  });
});
