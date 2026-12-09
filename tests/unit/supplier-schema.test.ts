import { describe, expect, it } from "vitest";
import { supplierSchema, updateSupplierSchema } from "../../schema/supplier";

describe("supplierSchema", () => {
  it("requires a name", () => {
    const r = supplierSchema.safeParse({ name: "   " });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe("Required");
  });
  it("defaults status to active", () =>
    expect(supplierSchema.parse({ name: "Bansalan Hog Farm" }).status).toBe("active"));
  it("drops empty optional fields on create", () =>
    expect(supplierSchema.parse({ name: "A", fax: "" }).fax).toBeUndefined());
  it("rejects a bad email", () =>
    expect(supplierSchema.safeParse({ name: "A", email: "nope" }).success).toBe(false));
  it("ignores a code sent by the client", () =>
    expect("code" in supplierSchema.parse({ name: "A", code: "SUP-9" })).toBe(false));
  it("rejects a name over 120 characters", () =>
    expect(supplierSchema.safeParse({ name: "x".repeat(121) }).success).toBe(false));
});

describe("updateSupplierSchema", () => {
  it('turns "" into null', () => expect(updateSupplierSchema.parse({ fax: "" }).fax).toBeNull());
  it("rejects an empty body", () => expect(updateSupplierSchema.safeParse({}).success).toBe(false));
});
