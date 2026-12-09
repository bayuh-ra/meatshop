import { describe, expect, it } from "vitest";
import { canAccessBranch, branchWhere } from "../../lib/rbac/branch";
import { HttpError } from "../../lib/http";
import type { SessionUser } from "../../lib/auth/session";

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
const admin = mk({ userType: "admin", branchId: null, roleScope: "all_branches" });
const superAdmin = mk({ userType: "super_admin", branchId: null, roleScope: "platform" });

describe("branch scope", () => {
  it("lets branch staff into their own branch only", () => {
    expect(canAccessBranch(staffA, "branch-a")).toBe(true);
    expect(canAccessBranch(staffA, "branch-b")).toBe(false);
  });
  it("lets admin and super admin into every branch", () => {
    expect(canAccessBranch(admin, "branch-b")).toBe(true);
    expect(canAccessBranch(superAdmin, "branch-b")).toBe(true);
  });
  it("gives branch staff with no branch nothing", () => {
    expect(canAccessBranch({ ...staffA, branchId: null }, "branch-a")).toBe(false);
    expect(() => branchWhere({ ...staffA, branchId: null })).toThrow(HttpError);
  });
  it("gives customers no branch access", () => {
    expect(canAccessBranch(mk({ userType: "customer", branchId: null, roleScope: null }), "branch-a")).toBe(false);
  });
  it("filters branch staff queries by their branch", () => expect(branchWhere(staffA)).toEqual({ branchId: "branch-a" }));
  it("does not filter for admin", () => expect(branchWhere(admin)).toEqual({}));
  it("does not filter for super admin", () => expect(branchWhere(superAdmin)).toEqual({}));
  it("throws for customers", () =>
    expect(() => branchWhere(mk({ userType: "customer", branchId: null, roleScope: null }))).toThrow(HttpError));
  it("denies non-active users branch access", () => {
    for (const status of ["suspended", "deactivated"] as const) {
      expect(canAccessBranch({ ...staffA, status }, "branch-a")).toBe(false);
      expect(canAccessBranch({ ...admin, status }, "branch-a")).toBe(false);
      expect(() => branchWhere({ ...staffA, status })).toThrow(HttpError);
      expect(() => branchWhere({ ...admin, status })).toThrow(HttpError);
    }
  });
});
