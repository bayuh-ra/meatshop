import { describe, expect, it } from "vitest";
import { customerStatusSchema } from "../../schema/customer";

describe("customerStatusSchema", () => {
  it.each(["active", "suspended"])("accepts %s", (status) => {
    expect(customerStatusSchema.safeParse({ status }).success).toBe(true);
  });
  it.each(["deactivated", "banned", "", 1])("rejects %s", (status) => {
    expect(customerStatusSchema.safeParse({ status }).success).toBe(false);
  });
  it("rejects a missing status", () => {
    expect(customerStatusSchema.safeParse({}).success).toBe(false);
  });
});
