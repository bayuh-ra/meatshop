import { describe, expect, it } from "vitest";
import {
  changePasswordSchema,
  emailSchema,
  forgotPasswordSchema,
  loginSchema,
  normalizeEmail,
  passwordSchema,
  phMobileSchema,
  registerSchema,
  resetPasswordSchema,
} from "../../schema/auth";

const validReg = {
  email: "ana@shop.com",
  username: "ana.cruz",
  password: "Correct-horse-9",
  confirmPassword: "Correct-horse-9",
  firstName: "Ana",
  lastName: "Cruz",
  mobile: "09171234567",
  acceptedTerms: true,
};

describe("auth schemas", () => {
  it.each([
    ["09171234567", "+639171234567"],
    ["+639171234567", "+639171234567"],
    ["0917 123 4567", "+639171234567"],
    ["0917-123-4567", "+639171234567"],
  ])("normalizes %s", (raw, out) => expect(phMobileSchema.parse(raw)).toBe(out));

  it.each(["0817123456", "091712345678", "+63917123456", "09abc123456"])("rejects %s", (raw) =>
    expect(phMobileSchema.safeParse(raw).success).toBe(false),
  );

  it("trims and lowercases email", () => {
    expect(emailSchema.parse("  Ana@Shop.COM ")).toBe("ana@shop.com");
    expect(normalizeEmail("  Ana@Shop.COM ")).toBe("ana@shop.com");
  });

  it("requires password of at least 8 characters", () =>
    expect(passwordSchema.safeParse("short").success).toBe(false));

  it("rejects passwords over 128 characters", () =>
    expect(passwordSchema.safeParse("a".repeat(129)).success).toBe(false));

  it("does not ask for an address at registration", () =>
    expect(Object.keys(registerSchema.shape)).toEqual([
      "email",
      "username",
      "password",
      "confirmPassword",
      "firstName",
      "lastName",
      "mobile",
      "acceptedTerms",
    ]));

  it("accepts a valid registration and normalizes the mobile", () =>
    expect(registerSchema.parse(validReg).mobile).toBe("+639171234567"));

  it("rejects mismatched confirmPassword", () =>
    expect(registerSchema.safeParse({ ...validReg, confirmPassword: "x" }).success).toBe(false));

  it("validates login, forgot and reset payloads", () => {
    expect(loginSchema.safeParse({ username: "ana.cruz", password: "x" }).success).toBe(true);
    expect(forgotPasswordSchema.safeParse({ email: "nope" }).success).toBe(false);
    expect(
      resetPasswordSchema.safeParse({ token: "t", password: "Correct-horse-9", confirmPassword: "Correct-horse-9" })
        .success,
    ).toBe(true);
    expect(
      resetPasswordSchema.safeParse({ token: "t", password: "Correct-horse-9", confirmPassword: "different" }).success,
    ).toBe(false);
  });
});

describe("changePasswordSchema", () => {
  const ok = { currentPassword: "old-pass-1", newPassword: "New-pass-123", confirmPassword: "New-pass-123" };
  it("accepts a matching new password", () => expect(changePasswordSchema.safeParse(ok).success).toBe(true));
  it("refuses a mismatched confirmation", () =>
    expect(changePasswordSchema.safeParse({ ...ok, confirmPassword: "other-pass-1" }).success).toBe(false));
  it("refuses a short new password", () =>
    expect(changePasswordSchema.safeParse({ ...ok, newPassword: "short", confirmPassword: "short" }).success).toBe(false));
  it("refuses reusing the current password", () =>
    expect(changePasswordSchema.safeParse({ ...ok, newPassword: "old-pass-1", confirmPassword: "old-pass-1" }).success).toBe(false));
});
