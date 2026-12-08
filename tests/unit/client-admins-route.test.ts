import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "../../lib/http";

const requirePlatform = vi.fn();
const setClientAdminStatus = vi.fn();
const forceLogOutClientAdmin = vi.fn();
vi.mock("../../lib/auth/session", () => ({ requirePlatform: () => requirePlatform() }));
vi.mock("../../services/platform/client-admins", () => ({
  setClientAdminStatus: (...a: unknown[]) => setClientAdminStatus(...a),
  forceLogOutClientAdmin: (...a: unknown[]) => forceLogOutClientAdmin(...a),
}));

import { PATCH } from "../../app/api/admin/platform/client-admins/[id]/route";
import { DELETE } from "../../app/api/admin/platform/client-admins/[id]/sessions/route";

const GOOD = "11111111-1111-4111-8111-111111111111";
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const patch = (id: string, body: unknown) =>
  PATCH(new Request("http://localhost/x", { method: "PATCH", body: JSON.stringify(body) }), ctx(id));
const del = (id: string) => DELETE(new Request("http://localhost/x", { method: "DELETE" }), ctx(id));

beforeEach(() => {
  vi.clearAllMocks();
  requirePlatform.mockResolvedValue({ id: "pa", userType: "super_admin" });
  setClientAdminStatus.mockResolvedValue({ id: GOOD });
  forceLogOutClientAdmin.mockResolvedValue({ ended: 1 });
});

describe("PATCH /api/admin/platform/client-admins/[id]", () => {
  it("suspends through the service", async () => {
    expect((await patch(GOOD, { status: "suspended" })).status).toBe(200);
    expect(setClientAdminStatus).toHaveBeenCalledWith(GOOD, "suspended");
  });
  it("answers 403 for anyone who is not a platform account", async () => {
    requirePlatform.mockRejectedValue(new HttpError(403, "FORBIDDEN", "Not allowed"));
    expect((await patch(GOOD, { status: "suspended" })).status).toBe(403);
    expect(setClientAdminStatus).not.toHaveBeenCalled();
  });
  it("answers 400 for a bad id or status", async () => {
    expect((await patch("nope", { status: "suspended" })).status).toBe(400);
    expect((await patch(GOOD, { status: "deactivated" })).status).toBe(400);
    expect(setClientAdminStatus).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/admin/platform/client-admins/[id]/sessions", () => {
  it("logs the admin out everywhere", async () => {
    const res = await del(GOOD);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ended: 1 });
  });
  it("answers 401 when logged out", async () => {
    requirePlatform.mockRejectedValue(new HttpError(401, "UNAUTHORIZED", "Log in"));
    expect((await del(GOOD)).status).toBe(401);
    expect(forceLogOutClientAdmin).not.toHaveBeenCalled();
  });
});
