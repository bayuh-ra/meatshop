import { describe, expect, it } from "vitest";
import { classifyPath } from "../../lib/route-access";
import { HOME, LOGIN, homeFor, landingFor, loginFor } from "../../constants/routes";

describe("classifyPath", () => {
  it.each([
    ["/", "public"], ["/products/pork-belly", "public"], ["/login", "public"], ["/sign-up", "public"],
    ["/internal/login", "public"], ["/internal/forgot-password", "public"], ["/internal/reset-password", "public"],
    ["/rider/login", "public"], ["/rider/forgot-password", "public"], ["/rider/reset-password", "public"],
    ["/platform/login", "public"], ["/platform/forgot-password", "public"], ["/platform/reset-password", "public"],
    ["/platform", "platform"], ["/platform/modules", "platform"], ["/platform/limits", "platform"],
    ["/account", "customer"], ["/my-orders", "customer"], ["/checkout", "customer"], ["/credits", "public"],
    ["/internal", "staff"], ["/internal/dashboard", "staff"], ["/internal/orders/abc", "staff"],
    ["/internal/admin/users", "staff"], ["/internal/platform", "staff"],
    ["/rider", "rider"], ["/rider/jobs/x", "rider"], ["/rider/profile", "rider"],
    ["/api/admin/users", "api-admin"],
  ])("%s is %s", (p, k) => expect(classifyPath(p)).toBe(k));

  it.each([["/internalx"], ["/riders"], ["/accounting"], ["/api/administrator"], ["/dashboard"], ["/admin/users"], ["/platformx"]])(
    "%s is public (segment match / old path)",
    (p) => expect(classifyPath(p)).toBe("public"),
  );
});

describe("loginFor", () => {
  it("sends rider paths to the rider login", () => expect(loginFor("/rider/jobs/x")).toBe("/rider/login"));
  it("sends internal paths to the staff login", () => expect(loginFor("/internal/orders")).toBe("/internal/login"));
  it("sends everything else to the customer login", () => expect(loginFor("/account")).toBe("/login"));
  it("matches whole segments only", () => expect(loginFor("/riders")).toBe(LOGIN.customer));
  it("staff home is the internal dashboard", () => expect(HOME.staff).toBe("/internal/dashboard"));
  it("sends platform paths to the LAP IT platform login", () => expect(loginFor("/platform/modules")).toBe("/platform/login"));
  it("platform home is /platform", () => expect(HOME.platform).toBe("/platform"));
});

describe("landingFor", () => {
  it("honours a ?next= inside the staff area", () => expect(landingFor("staff", "/internal/orders/1")).toBe("/internal/orders/1"));
  it("falls back to the staff home for outside or missing next", () => {
    expect(landingFor("staff", "/account")).toBe(HOME.staff);
    expect(landingFor("staff", undefined)).toBe(HOME.staff);
    expect(landingFor("staff", "//evil.com/internal")).toBe(HOME.staff);
    expect(landingFor("staff", "/internalx")).toBe(HOME.staff);
  });
  it("keeps the platform account in the platform area", () => {
    expect(landingFor("platform", "/platform/limits")).toBe("/platform/limits");
    expect(landingFor("platform", "/internal/dashboard")).toBe("/platform");
    expect(landingFor("platform", "/platformx")).toBe("/platform");
  });
  it("keeps riders in the rider area", () => {
    expect(landingFor("rider", "/rider/jobs/1")).toBe("/rider/jobs/1");
    expect(landingFor("rider", "/internal/dashboard")).toBe("/rider");
  });
});

describe("homeFor", () => {
  it("sends the Rider role to the rider app", () => expect(homeFor("branch_staff", "Rider")).toBe("/rider"));
  it("sends other branch staff to the dashboard", () => expect(homeFor("branch_staff", "Order Desk")).toBe("/internal/dashboard"));
  it("sends shop admins to the dashboard", () => expect(homeFor("admin", "Admin")).toBe("/internal/dashboard"));
  it("sends LAP IT accounts to the platform", () => expect(homeFor("super_admin", "Super Admin")).toBe("/platform"));
  it("sends customers to the shop", () => expect(homeFor("customer", "")).toBe("/"));
});
