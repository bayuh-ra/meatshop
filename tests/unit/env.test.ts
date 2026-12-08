import { describe, expect, it } from "vitest";
import { parseEnv } from "../../lib/env";

const valid = {
  DATABASE_URL: "postgresql://user:pass@localhost:5432/db",
  DIRECT_URL: "postgresql://user:pass@localhost:5432/db",
  BETTER_AUTH_SECRET: "a".repeat(32),
  BETTER_AUTH_URL: "http://localhost:3100",
  SUPER_ADMIN_EMAIL: "admin@example.com",
  SUPER_ADMIN_PASSWORD: "a-long-password-123",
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
  it("allows super admin credentials to be absent at runtime", () => {
    const env = parseEnv({ ...valid, SUPER_ADMIN_EMAIL: undefined, SUPER_ADMIN_PASSWORD: undefined });
    expect(env.SUPER_ADMIN_EMAIL).toBeUndefined();
  });
  it("accepts SUPER_ADMIN_USERNAME and lowercases it", () => {
    expect(parseEnv({ ...valid, SUPER_ADMIN_USERNAME: "SuperAdmin" }).SUPER_ADMIN_USERNAME).toBe("superadmin");
  });
  it("rejects a SUPER_ADMIN_USERNAME in the wrong format", () => {
    expect(() => parseEnv({ ...valid, SUPER_ADMIN_USERNAME: "1 admin" })).toThrow();
  });
  it("rejects a SUPER_ADMIN_PASSWORD shorter than 12 characters", () => {
    expect(() => parseEnv({ ...valid, SUPER_ADMIN_PASSWORD: "short" })).toThrow();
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

describe("production requirements", () => {
  const prod = { ...valid, NODE_ENV: "production", BETTER_AUTH_URL: "https://shop.example.com", EMAIL_FROM: "Meat Shop <no-reply@shop.example.com>" };

  it("accepts a complete production environment", () => {
    expect(parseEnv(prod).BETTER_AUTH_URL).toBe("https://shop.example.com");
  });
  it("requires RESEND_API_KEY", () => {
    expect(() => parseEnv({ ...prod, RESEND_API_KEY: undefined })).toThrow(/RESEND_API_KEY/);
  });
  it("rejects the default or a localhost EMAIL_FROM", () => {
    expect(() => parseEnv({ ...prod, EMAIL_FROM: undefined })).toThrow(/EMAIL_FROM/);
    expect(() => parseEnv({ ...prod, EMAIL_FROM: "Shop <no-reply@localhost>" })).toThrow(/EMAIL_FROM/);
  });
  it("requires an https BETTER_AUTH_URL", () => {
    expect(() => parseEnv({ ...prod, BETTER_AUTH_URL: "http://shop.example.com" })).toThrow(/BETTER_AUTH_URL/);
  });
  it("does not apply outside production", () => {
    expect(() => parseEnv({ ...valid, NODE_ENV: "development", RESEND_API_KEY: undefined })).not.toThrow();
  });
});
