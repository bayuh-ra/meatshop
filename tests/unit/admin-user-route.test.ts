import { beforeEach, describe, expect, it, vi } from "vitest";

const requirePermission = vi.fn();
const can = vi.fn();
const updateInternalUser = vi.fn();
const deactivateInternalUser = vi.fn();
vi.mock("../../src/server/authz/can", () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a), can: (...a: unknown[]) => can(...a) }));
vi.mock("../../src/server/access/users", () => ({
  updateInternalUser: (...a: unknown[]) => updateInternalUser(...a),
  deactivateInternalUser: (...a: unknown[]) => deactivateInternalUser(...a),
}));

import { DELETE, PATCH } from "../../app/api/admin/users/[id]/route";

const GOOD = "11111111-1111-4111-8111-111111111111";
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const patch = (id: string) =>
  PATCH(new Request("http://localhost/x", { method: "PATCH", body: JSON.stringify({ name: "Sam" }) }), ctx(id));

describe("/api/admin/users/[id] id validation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requirePermission.mockResolvedValue({ id: "actor" });
    can.mockResolvedValue(false);
    updateInternalUser.mockResolvedValue({ id: GOOD });
    deactivateInternalUser.mockResolvedValue({ id: GOOD });
  });

  it("PATCH with a non-UUID id answers 400 and never reaches the service", async () => {
    const res = await patch("not-a-uuid");
    expect(res.status).toBe(400);
    expect(updateInternalUser).not.toHaveBeenCalled();
  });
  it("DELETE with a non-UUID id answers 400 and never reaches the service", async () => {
    const res = await DELETE(new Request("http://localhost/x", { method: "DELETE" }), ctx("42"));
    expect(res.status).toBe(400);
    expect(deactivateInternalUser).not.toHaveBeenCalled();
  });
  it("accepts a UUID", async () => {
    expect((await patch(GOOD)).status).toBe(200);
    expect(updateInternalUser).toHaveBeenCalledWith({ id: "actor" }, GOOD, { name: "Sam" }, { canDelete: false });
  });
});
