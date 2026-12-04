import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { HttpError, withApi } from "../../src/server/http";

const req = new Request("http://localhost/x");

describe("withApi", () => {
  afterEach(() => vi.restoreAllMocks());

  it("converts HttpError to its status and code", async () => {
    const res = await withApi(async (): Promise<Response> => {
      throw new HttpError(409, "EMAIL_TAKEN", "Email already registered");
    })(req, {});
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: "EMAIL_TAKEN", message: "Email already registered" });
  });

  it("converts ZodError to 400 VALIDATION with flattened fields", async () => {
    const res = await withApi(async (): Promise<Response> => {
      z.object({ email: z.string().email() }).parse({ email: "bad" });
      return Response.json({});
    })(req, {});
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("VALIDATION");
    expect(body.fields.email.length).toBeGreaterThan(0);
  });

  it("converts unknown errors to 500 INTERNAL without leaking the message", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await withApi(async (): Promise<Response> => {
      throw new Error("secret db detail");
    })(req, {});
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(text).toContain("INTERNAL");
    expect(text).not.toContain("secret");
  });

  it("passes through a normal response", async () => {
    const res = await withApi(async () => Response.json({ ok: true }))(req, {});
    expect(await res.json()).toEqual({ ok: true });
  });
});

describe("withApi control-flow errors", () => {
  it("rethrows Next.js redirect instead of returning 500", async () => {
    const { redirect } = await import("next/navigation");
    await expect(
      withApi(async (): Promise<Response> => {
        return redirect("/login");
      })(req, {}),
    ).rejects.toMatchObject({ digest: expect.stringContaining("NEXT_REDIRECT") });
  });

  it("rethrows Next.js notFound instead of returning 500", async () => {
    const { notFound } = await import("next/navigation");
    await expect(
      withApi(async (): Promise<Response> => {
        return notFound();
      })(req, {}),
    ).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
  });
});
