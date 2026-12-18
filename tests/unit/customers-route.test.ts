import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "../../lib/http";

const requirePermission = vi.fn();
const listCustomers = vi.fn();
const setCustomerStatus = vi.fn();
vi.mock("../../lib/rbac/can", () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a) }));
vi.mock("../../services/customers", () => ({
  listCustomers: (...a: unknown[]) => listCustomers(...a),
  setCustomerStatus: (...a: unknown[]) => setCustomerStatus(...a),
}));

import { GET } from "../../app/api/admin/customers/route";
import { PATCH } from "../../app/api/admin/customers/[id]/route";

const GOOD = "11111111-1111-4111-8111-111111111111";
const ADMIN = { id: "actor", userType: "admin", status: "active", branchId: null };
const STAFF = { id: "actor", userType: "branch_staff", status: "active", branchId: "b1" };
const patch = (id: string, body: unknown) =>
  PATCH(new Request("http://localhost/x", { method: "PATCH", body: JSON.stringify(body) }), { params: Promise.resolve({ id }) });

describe("/api/admin/customers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requirePermission.mockResolvedValue(ADMIN);
    listCustomers.mockResolvedValue([]);
    setCustomerStatus.mockResolvedValue({ id: GOOD });
  });

  it("GET checks users:read", async () => {
    const res = await GET(new Request("http://localhost/x"), {} as never);
    expect(requirePermission).toHaveBeenCalledWith("users", "read");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ customers: [] });
  });
  it("GET answers 403 for branch staff", async () => {
    requirePermission.mockResolvedValue(STAFF);
    const res = await GET(new Request("http://localhost/x"), {} as never);
    expect(res.status).toBe(403);
    expect(JSON.stringify(await res.json())).toContain("Only Admins can manage customers");
    expect(listCustomers).not.toHaveBeenCalled();
  });
  it("PATCH checks users:update and passes the actor, id and status", async () => {
    const res = await patch(GOOD, { status: "suspended" });
    expect(requirePermission).toHaveBeenCalledWith("users", "update");
    expect(res.status).toBe(200);
    expect(setCustomerStatus).toHaveBeenCalledWith(ADMIN, GOOD, "suspended");
  });
  it("PATCH without users:update answers 403", async () => {
    requirePermission.mockRejectedValue(new HttpError(403, "FORBIDDEN", "Not allowed"));
    const res = await patch(GOOD, { status: "suspended" });
    expect(res.status).toBe(403);
    expect(setCustomerStatus).not.toHaveBeenCalled();
  });
  it("PATCH answers 403 for branch staff", async () => {
    requirePermission.mockResolvedValue(STAFF);
    const res = await patch(GOOD, { status: "suspended" });
    expect(res.status).toBe(403);
    expect(setCustomerStatus).not.toHaveBeenCalled();
  });
  it("PATCH with status deactivated answers 400", async () => {
    const res = await patch(GOOD, { status: "deactivated" });
    expect(res.status).toBe(400);
    expect(setCustomerStatus).not.toHaveBeenCalled();
  });
  it("PATCH with a non-UUID id answers 400", async () => {
    const res = await patch("nope", { status: "active" });
    expect(res.status).toBe(400);
    expect(setCustomerStatus).not.toHaveBeenCalled();
  });
});
