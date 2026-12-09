import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "../../lib/http";

const requirePermission = vi.fn();
const listSuppliers = vi.fn();
const createSupplier = vi.fn();
const updateSupplier = vi.fn();
vi.mock("../../lib/rbac/can", () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a) }));
vi.mock("../../services/suppliers", () => ({
  listSuppliers: (...a: unknown[]) => listSuppliers(...a),
  createSupplier: (...a: unknown[]) => createSupplier(...a),
  updateSupplier: (...a: unknown[]) => updateSupplier(...a),
}));

import { GET, POST } from "../../app/api/admin/suppliers/route";
import { PATCH } from "../../app/api/admin/suppliers/[id]/route";

const GOOD = "11111111-1111-4111-8111-111111111111";
const post = (body: unknown) =>
  POST(new Request("http://localhost/x", { method: "POST", body: JSON.stringify(body) }), {} as never);

describe("/api/admin/suppliers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requirePermission.mockResolvedValue({ id: "actor" });
    listSuppliers.mockResolvedValue([]);
    createSupplier.mockResolvedValue({ id: GOOD, code: "SUP-001" });
    updateSupplier.mockResolvedValue({ id: GOOD });
  });

  it("POST without suppliers:create answers 403", async () => {
    requirePermission.mockRejectedValue(new HttpError(403, "FORBIDDEN", "Not allowed"));
    const res = await post({ name: "Acme" });
    expect(res.status).toBe(403);
    expect(createSupplier).not.toHaveBeenCalled();
  });
  it("POST checks suppliers:create", async () => {
    const res = await post({ name: "Acme" });
    expect(requirePermission).toHaveBeenCalledWith("suppliers", "create");
    expect(res.status).toBe(201);
  });
  it("POST with a blank name answers 400 with a name field error", async () => {
    const res = await post({ name: "  " });
    expect(res.status).toBe(400);
    expect(JSON.stringify(await res.json())).toContain("name");
    expect(createSupplier).not.toHaveBeenCalled();
  });
  it("PATCH with a non-UUID id answers 400", async () => {
    const res = await PATCH(
      new Request("http://localhost/x", { method: "PATCH", body: JSON.stringify({ name: "Sam" }) }),
      { params: Promise.resolve({ id: "nope" }) },
    );
    expect(res.status).toBe(400);
    expect(updateSupplier).not.toHaveBeenCalled();
  });
  it("GET checks suppliers:read", async () => {
    const res = await GET(new Request("http://localhost/x"), {} as never);
    expect(requirePermission).toHaveBeenCalledWith("suppliers", "read");
    expect(res.status).toBe(200);
  });
});
