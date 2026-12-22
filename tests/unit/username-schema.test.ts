import { describe, expect, it } from "vitest";
import { loginSchema, registerSchema, usernameSchema } from "../../schema/auth";

const ok = (v: string) => usernameSchema.safeParse(v);

describe("usernameSchema", () => {
  it("accepts lowercase letters, numbers, dot and underscore, starting with a letter", () => {
    expect(ok("juan.delacruz").data).toBe("juan.delacruz");
    expect(ok("ana_2").data).toBe("ana_2");
  });

  it("trims and lowercases so Juan and juan are the same username", () => {
    expect(ok("  Juan.DelaCruz ").data).toBe("juan.delacruz");
  });

  it("accepts exactly 4 and exactly 20 characters", () => {
    expect(ok("abcd").success).toBe(true);
    expect(ok("a".repeat(20)).success).toBe(true);
  });

  it("rejects 3 and 21 characters", () => {
    expect(ok("abc").success).toBe(false);
    expect(ok("a".repeat(21)).success).toBe(false);
  });

  it("rejects a username that does not start with a letter", () => {
    for (const v of ["1juan", "_juan", ".juan"]) expect(ok(v).success).toBe(false);
  });

  it("rejects spaces, dashes, @ and other symbols", () => {
    for (const v of ["juan cruz", "juan-cruz", "juan@shop", "juañ"]) expect(ok(v).success).toBe(false);
  });
});

describe("login and sign up use the username", () => {
  it("loginSchema takes a username, not an email", () => {
    expect(loginSchema.safeParse({ username: "Juan.Cruz", password: "x" }).data).toEqual({ username: "juan.cruz", password: "x" });
    expect(loginSchema.safeParse({ email: "a@b.co", password: "x" }).success).toBe(false);
  });

  it("registerSchema requires a valid username", () => {
    const base = { email: "ana@shop.com", password: "Correct-horse-9", confirmPassword: "Correct-horse-9", firstName: "Ana", lastName: "Cruz", mobile: "09171234567", acceptedTerms: true };
    expect(registerSchema.safeParse(base).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, username: "ana.cruz" }).data?.username).toBe("ana.cruz");
  });
});

describe("Add staff uses the username", async () => {
  const { createInternalUserSchema } = await import("../../schema/access");
  const staff = { email: "s@x.com", name: "Sam", password: "Correct-horse-9", userType: "admin", roleId: "00000000-0000-4000-8000-000000000001" };

  it("requires a valid username and lowercases it", () => {
    expect(createInternalUserSchema.safeParse(staff).success).toBe(false);
    expect(createInternalUserSchema.safeParse({ ...staff, username: "1 bad" }).success).toBe(false);
    expect(createInternalUserSchema.safeParse({ ...staff, username: "Sam.Cruz" }).data?.username).toBe("sam.cruz");
  });
});
