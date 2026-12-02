import { describe, expect, it } from "vitest";
import { classifyPath } from "../../src/lib/route-access";

describe("classifyPath", () => {
  it.each([
    ["/", "public"], ["/products/pork-belly", "public"], ["/signin", "public"], ["/login", "public"],
    ["/account", "customer"], ["/my-orders", "customer"], ["/checkout", "customer"], ["/credits", "customer"],
    ["/dashboard", "staff"], ["/orders", "staff"], ["/orders/abc", "staff"], ["/inventory", "staff"], ["/catalog", "staff"],
    ["/customers", "staff"], ["/delivery", "staff"], ["/reports", "staff"], ["/admin/users", "staff"], ["/platform", "staff"],
    ["/rider", "staff"], ["/staff", "staff"], ["/support", "staff"], ["/promotions", "staff"], ["/purchasing", "staff"],
    ["/api/admin/users", "api-admin"],
  ])("%s is %s", (p, k) => expect(classifyPath(p)).toBe(k));

  it.each([["/ordersx"], ["/accounting"], ["/api/administrator"], ["/dashboards"]])("%s is public (segment match)", (p) =>
    expect(classifyPath(p)).toBe("public"));
});
