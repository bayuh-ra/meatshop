import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiFetch, errorMessage } from "../../lib/api-client";
import { applyApiError } from "../../lib/form-errors";

const reply = (status: number, body: unknown) => vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));

afterEach(() => vi.unstubAllGlobals());

describe("apiFetch", () => {
  it("returns the JSON body and sends JSON when there is a body", async () => {
    const f = reply(201, { id: "a1" });
    vi.stubGlobal("fetch", f);
    await expect(apiFetch("/api/x", { method: "POST", body: { key: "k" } })).resolves.toEqual({ id: "a1" });
    expect(f).toHaveBeenCalledWith("/api/x", expect.objectContaining({ method: "POST", body: '{"key":"k"}', headers: { "content-type": "application/json" } }));
  });

  it("throws ApiError with status, code, message and fields", async () => {
    vi.stubGlobal("fetch", reply(409, { error: "DUPLICATE", message: "Already exists", fields: { key: ["Already exists"] } }));
    await expect(apiFetch("/api/x")).rejects.toMatchObject({ status: 409, code: "DUPLICATE", message: "Already exists", fields: { key: ["Already exists"] } });
  });

  it("turns a network failure into status 0", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(apiFetch("/api/x")).rejects.toMatchObject({ status: 0, code: "NETWORK" });
  });
});

describe("errorMessage", () => {
  it("shows the server message for 403/409, a generic one otherwise", () => {
    expect(errorMessage(new ApiError(409, "ROLE_IN_USE", "Reassign them first."))).toBe("Reassign them first.");
    expect(errorMessage(new ApiError(403, "FORBIDDEN"))).toBe("You are not allowed to do that.");
    expect(errorMessage(new ApiError(500, "INTERNAL"))).toBe("Something went wrong. Please try again.");
    expect(errorMessage(new Error("x"))).toBe("Something went wrong. Please try again.");
  });
});

describe("applyApiError", () => {
  it("puts field errors under their fields and returns no form message", () => {
    const setError = vi.fn();
    const msg = applyApiError(new ApiError(400, "VALIDATION", undefined, { key: ["Bad key"] }), setError, ["key", "name"] as const);
    expect(setError).toHaveBeenCalledWith("key", { message: "Bad key" });
    expect(msg).toBe("");
  });

  it("returns a form message when no field matches", () => {
    const setError = vi.fn();
    expect(applyApiError(new ApiError(403, "FORBIDDEN", "No"), setError, ["key"] as const)).toBe("No");
    expect(setError).not.toHaveBeenCalled();
  });
});
