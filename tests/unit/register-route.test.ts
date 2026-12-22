import { beforeEach, describe, expect, it, vi } from "vitest";

const createUserWithPassword = vi.fn();
const sendVerificationEmail = vi.fn();
const signInEmail = vi.fn();
vi.mock("../../lib/auth/create-user", () => ({ createUserWithPassword: (i: unknown) => createUserWithPassword(i) }));
vi.mock("../../lib/auth/auth", () => ({ auth: { api: { signInEmail: (i: unknown) => signInEmail(i), sendVerificationEmail: (i: unknown) => sendVerificationEmail(i) } } }));
const rateLimit = vi.fn();
vi.mock("../../lib/rate-limit", () => ({ rateLimit: (...a: unknown[]) => rateLimit(...a) }));
const pageFindMany = vi.fn();
vi.mock("../../lib/db", () => ({ prisma: { page: { findMany: (a: unknown) => pageFindMany(a) } } }));
const recordAcceptance = vi.fn();
vi.mock("../../lib/pages/acceptance", () => ({ recordAcceptance: (...a: unknown[]) => recordAcceptance(...a) }));

import { POST } from "../../app/api/register/route";
import { HttpError } from "../../lib/http";

const validReg = {
  email: "ana@shop.com",
  username: "Ana.Cruz",
  password: "Correct-horse-9",
  confirmPassword: "Correct-horse-9",
  firstName: "Ana",
  lastName: "Cruz",
  mobile: "09171234567",
  acceptedTerms: true,
};
const req = (body: unknown) =>
  new Request("http://localhost/api/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

describe("POST /api/register", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rateLimit.mockResolvedValue(undefined);
    createUserWithPassword.mockResolvedValue({ userId: "u1" });
    sendVerificationEmail.mockResolvedValue({ status: true });
    pageFindMany.mockResolvedValue([{ id: "terms-id" }, { id: "privacy-id" }]);
    recordAcceptance.mockResolvedValue(undefined);
  });

  it("records acceptance of the required pages for the new customer", async () => {
    await POST(req(validReg), {});
    expect(recordAcceptance).toHaveBeenCalledWith("u1", ["terms-id", "privacy-id"]);
  });

  it("rejects a registration that does not accept the terms", async () => {
    const res = await POST(req({ ...validReg, acceptedTerms: undefined }), {});
    expect(res.status).toBe(400);
    expect(createUserWithPassword).not.toHaveBeenCalled();
    expect(recordAcceptance).not.toHaveBeenCalled();
  });

  it("creates a customer with user_type customer", async () => {
    const res = await POST(req(validReg), {});
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true, verificationSent: true });
    expect(createUserWithPassword).toHaveBeenCalledWith(
      expect.objectContaining({
        userType: "customer",
        email: "ana@shop.com",
        username: "ana.cruz",
        name: "Ana Cruz",
        customer: { firstName: "Ana", lastName: "Cruz", mobile: "+639171234567" },
      }),
    );
  });

  it("sends a verification email and does not sign the customer in", async () => {
    const res = await POST(req(validReg), {});
    expect(sendVerificationEmail).toHaveBeenCalledWith({ body: { email: "ana@shop.com", callbackURL: "/email-verified" } });
    expect(signInEmail).not.toHaveBeenCalled();
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("still returns 201 when the verification email fails", async () => {
    sendVerificationEmail.mockRejectedValue(new Error("smtp"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await POST(req(validReg), {});
    expect(res.status).toBe(201);
  });

  it("ignores a userType sent by the client", async () => {
    await POST(req({ ...validReg, userType: "super_admin" }), {});
    expect(createUserWithPassword).toHaveBeenCalledWith(expect.objectContaining({ userType: "customer" }));
  });

  it("rate limits by the proxy-appended (right-most) client IP, 5 per hour", async () => {
    const r = new Request("http://localhost/api/register", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "1.2.3.4, 5.6.7.8" },
      body: JSON.stringify(validReg),
    });
    await POST(r, {});
    expect(rateLimit).toHaveBeenCalledWith("register:5.6.7.8", 3600, 5);
  });

  it("returns 429 and creates nothing when rate limited", async () => {
    rateLimit.mockRejectedValue(new HttpError(429, "RATE_LIMITED", "Too many attempts. Please try again later."));
    const res = await POST(req(validReg), {});
    expect(res.status).toBe(429);
    expect(createUserWithPassword).not.toHaveBeenCalled();
  });

  it("returns 409 on a taken email", async () => {
    createUserWithPassword.mockRejectedValue(new HttpError(409, "EMAIL_TAKEN"));
    const res = await POST(req(validReg), {});
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("EMAIL_TAKEN");
  });

  it("returns 409 USERNAME_TAKEN on a taken username", async () => {
    createUserWithPassword.mockRejectedValue(new HttpError(409, "USERNAME_TAKEN"));
    const res = await POST(req(validReg), {});
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("USERNAME_TAKEN");
  });

  it("returns 400 with a field error for a badly formatted username", async () => {
    const res = await POST(req({ ...validReg, username: "1 bad" }), {});
    expect(res.status).toBe(400);
    expect((await res.json()).fields.username).toBeDefined();
    expect(createUserWithPassword).not.toHaveBeenCalled();
  });

  it("returns 400 with field errors for a bad mobile", async () => {
    const res = await POST(req({ ...validReg, mobile: "123" }), {});
    expect(res.status).toBe(400);
    expect((await res.json()).fields.mobile).toBeDefined();
    expect(createUserWithPassword).not.toHaveBeenCalled();
  });
});
