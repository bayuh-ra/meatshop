import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "../../lib/http";

const requirePlatform = vi.fn();
const createSuperAdmin = vi.fn();
const setSuperAdminStatus = vi.fn();
const updateOwnName = vi.fn();
vi.mock("../../lib/auth/session", () => ({ requirePlatform: () => requirePlatform() }));
vi.mock("../../services/platform/super-admins", () => ({
  createSuperAdmin: (...a: unknown[]) => createSuperAdmin(...a),
  setSuperAdminStatus: (...a: unknown[]) => setSuperAdminStatus(...a),
}));
vi.mock("../../services/platform/profile", () => ({ updateOwnName: (...a: unknown[]) => updateOwnName(...a) }));

import { POST } from "../../app/api/admin/platform/super-admins/route";
import { PATCH as PATCH_ONE } from "../../app/api/admin/platform/super-admins/[id]/route";
import { PATCH as PATCH_PROFILE } from "../../app/api/admin/platform/profile/route";

const GOOD = "11111111-1111-4111-8111-111111111111";
const me = { id: "pa", userType: "super_admin" };
const req = (method: string, body: unknown) => new Request("http://localhost/x", { method, body: JSON.stringify(body) });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const input = { email: "new@lap.ph", username: "lap.ana", name: "Ana Reyes", password: "Correct-horse-9" };

beforeEach(() => {
  vi.clearAllMocks();
  requirePlatform.mockResolvedValue(me);
  createSuperAdmin.mockResolvedValue({ id: GOOD });
  setSuperAdminStatus.mockResolvedValue({ id: GOOD });
  updateOwnName.mockResolvedValue({ name: "Ana" });
});

describe("POST /api/admin/platform/super-admins", () => {
  it("creates the account and answers 201", async () => {
    const res = await POST(req("POST", input), {} as never);
    expect(res.status).toBe(201);
    expect(createSuperAdmin).toHaveBeenCalledWith(me, input);
  });
  it("answers 403 for a shop account and creates nothing", async () => {
    requirePlatform.mockRejectedValue(new HttpError(403, "FORBIDDEN", "Not allowed"));
    expect((await POST(req("POST", input), {} as never)).status).toBe(403);
    expect(createSuperAdmin).not.toHaveBeenCalled();
  });
  it("answers 400 for a bad username", async () => {
    expect((await POST(req("POST", { ...input, username: "A!" }), {} as never)).status).toBe(400);
  });
});

describe("PATCH /api/admin/platform/super-admins/[id]", () => {
  it("passes the actor so self-changes can be refused", async () => {
    expect((await PATCH_ONE(req("PATCH", { status: "suspended" }), ctx(GOOD))).status).toBe(200);
    expect(setSuperAdminStatus).toHaveBeenCalledWith(me, GOOD, "suspended");
  });
  it("answers 400 for a bad id", async () => {
    expect((await PATCH_ONE(req("PATCH", { status: "suspended" }), ctx("x"))).status).toBe(400);
  });
});

describe("PATCH /api/admin/platform/profile", () => {
  it("changes the logged-in person's own name only", async () => {
    expect((await PATCH_PROFILE(req("PATCH", { name: " Ana ", userType: "admin" }), {} as never)).status).toBe(200);
    expect(updateOwnName).toHaveBeenCalledWith("pa", "Ana");
  });
  it("answers 401 when logged out", async () => {
    requirePlatform.mockRejectedValue(new HttpError(401, "UNAUTHORIZED", "Log in"));
    expect((await PATCH_PROFILE(req("PATCH", { name: "Ana" }), {} as never)).status).toBe(401);
    expect(updateOwnName).not.toHaveBeenCalled();
  });
});
