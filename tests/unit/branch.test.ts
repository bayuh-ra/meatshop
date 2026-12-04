import { describe, expect, it } from "vitest";
import { canAccessBranch, branchWhere } from "../../src/server/authz/branch";
import { HttpError } from "../../src/server/http";
import type { SessionUser } from "../../src/server/auth/session";

const mk = (o: Partial<SessionUser>): SessionUser => ({
  id: "u1",
  email: "a@b.com",
  userType: "branch_staff",
  status: "active",
  roleId: "r1",
  branchId: "branch-a",
  roleScope: "own_branch",
  ...o,
});
const staffA = mk({});
const superAdmin = mk({ userType: "super_admin", branchId: null, roleScope: "all_branches" });
const platformAdmin = mk({ userType: "platform_admin", branchId: null, roleScope: "platform" });

describe("branch scope", () => {
  it("lets branch staff into their own branch only", () => {
    expect(canAccessBranch(staffA, "branch-a")).toBe(true);
    expect(canAccessBranch(staffA, "branch-b")).toBe(false);
  });
  it("lets super admin and platform admin into every branch", () => {
    expect(canAccessBranch(superAdmin, "branch-b")).toBe(true);
    expect(canAccessBranch(platformAdmin, "branch-b")).toBe(true);
  });
  it("gives branch staff with no branch nothing", () => {
    expect(canAccessBranch({ ...staffA, branchId: null }, "branch-a")).toBe(false);
    expect(() => branchWhere({ ...staffA, branchId: null })).toThrow(HttpError);
  });
  it("gives customers no branch access", () => {
    expect(canAccessBranch(mk({ userType: "customer", branchId: null, roleScope: null }), "branch-a")).toBe(false);
  });
  it("filters branch staff queries by their branch", () => expect(branchWhere(staffA)).toEqual({ branchId: "branch-a" }));
  it("does not filter for super admin", () => expect(branchWhere(superAdmin)).toEqual({}));
  it("does not filter for platform admin", () => expect(branchWhere(platformAdmin)).toEqual({}));
  it("throws for customers", () =>
    expect(() => branchWhere(mk({ userType: "customer", branchId: null, roleScope: null }))).toThrow(HttpError));
  it("denies non-active users branch access", () => {
    for (const status of ["suspended", "deactivated"] as const) {
      expect(canAccessBranch({ ...staffA, status }, "branch-a")).toBe(false);
      expect(canAccessBranch({ ...superAdmin, status }, "branch-a")).toBe(false);
      expect(() => branchWhere({ ...staffA, status })).toThrow(HttpError);
      expect(() => branchWhere({ ...superAdmin, status })).toThrow(HttpError);
    }
  });
});
