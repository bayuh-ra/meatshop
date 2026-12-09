import { beforeEach, describe, expect, it, vi } from "vitest";

const { prisma, createUserWithPassword, sendVerificationEmail } = vi.hoisted(() => ({
  prisma: {
    user: { findMany: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn(), update: vi.fn() },
    role: { findFirst: vi.fn() },
    session: { deleteMany: vi.fn() },
    $transaction: vi.fn(),
  },
  createUserWithPassword: vi.fn(),
  sendVerificationEmail: vi.fn(),
}));
vi.mock("../../lib/db", () => ({ prisma }));
vi.mock("../../lib/auth/create-user", () => ({ createUserWithPassword }));
vi.mock("../../lib/auth/auth", () => ({ auth: { api: { sendVerificationEmail } } }));

import { createSuperAdmin, listSuperAdmins, setSuperAdminStatus } from "../../services/platform/super-admins";
import { updateOwnName } from "../../services/platform/profile";
import { createSuperAdminSchema, profileNameSchema } from "../../schema/platform";
import type { SessionUser } from "../../lib/auth/session";

const ME = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ROLE = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const me: SessionUser = { id: ME, email: "me@lap.ph", userType: "super_admin", status: "active", roleId: ROLE, branchId: null, roleScope: "platform" };
const target = (o = {}) => ({ id: OTHER, userType: "super_admin", status: "active", roleId: ROLE, branchId: null, role: { scope: "platform" }, suspendedByPlatform: false, ...o });
const input = { email: "new@lap.ph", username: "lap.ana", name: "Ana Reyes", password: "Correct-horse-9" };

beforeEach(() => {
  vi.clearAllMocks();
  prisma.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(prisma));
  prisma.user.findMany.mockResolvedValue([]);
  prisma.user.findUnique.mockResolvedValue(target());
  prisma.user.updateMany.mockResolvedValue({ count: 1 });
  prisma.user.update.mockResolvedValue({});
  prisma.role.findFirst.mockResolvedValue({ id: ROLE });
  prisma.session.deleteMany.mockResolvedValue({ count: 0 });
  createUserWithPassword.mockResolvedValue({ userId: "new-id" });
  sendVerificationEmail.mockResolvedValue({ status: true });
});

describe("listSuperAdmins", () => {
  it("lists only LAP IT super_admin accounts", async () => {
    await listSuperAdmins();
    expect(prisma.user.findMany.mock.calls[0][0].where).toEqual({ userType: "super_admin" });
  });
});

describe("createSuperAdmin", () => {
  it("creates a super_admin with the platform Super Admin role and sends the verify email", async () => {
    expect(await createSuperAdmin(me, input)).toEqual({ id: "new-id" });
    expect(prisma.role.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { name: "Super Admin", scope: "platform" } }));
    expect(createUserWithPassword).toHaveBeenCalledWith(expect.objectContaining({ ...input, userType: "super_admin", roleId: ROLE, createdById: ME }));
    expect(createUserWithPassword.mock.calls[0][0].emailVerified).toBeUndefined();
    expect(sendVerificationEmail).toHaveBeenCalledWith(expect.objectContaining({ body: expect.objectContaining({ email: input.email }) }));
  });
  it("still succeeds when the email fails to send", async () => {
    sendVerificationEmail.mockRejectedValue(new Error("smtp down"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await createSuperAdmin(me, input)).toEqual({ id: "new-id" });
  });
  it("answers 500 when the platform role is missing", async () => {
    prisma.role.findFirst.mockResolvedValue(null);
    await expect(createSuperAdmin(me, input)).rejects.toMatchObject({ status: 500 });
    expect(createUserWithPassword).not.toHaveBeenCalled();
  });
});

describe("setSuperAdminStatus", () => {
  it("suspends another super admin and ends their sessions", async () => {
    await setSuperAdminStatus(me, OTHER, "suspended");
    expect(prisma.user.updateMany).toHaveBeenCalledWith({ where: expect.objectContaining({ id: OTHER, status: "active" }), data: { status: "suspended", suspendedByPlatform: true } });
    expect(prisma.session.deleteMany).toHaveBeenCalledWith({ where: { userId: OTHER } });
  });
  it("never lets you change your own status", async () => {
    prisma.user.findUnique.mockResolvedValue(target({ id: ME }));
    await expect(setSuperAdminStatus(me, ME, "suspended")).rejects.toMatchObject({ status: 403 });
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });
  it("answers 404 for a shop account", async () => {
    prisma.user.findUnique.mockResolvedValue(target({ userType: "admin" }));
    await expect(setSuperAdminStatus(me, OTHER, "suspended")).rejects.toMatchObject({ status: 404 });
  });
});

describe("updateOwnName", () => {
  it("changes only the name of the logged-in person", async () => {
    await updateOwnName(ME, "Hannah Alcaide");
    expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: ME }, data: { name: "Hannah Alcaide" } });
  });
});

describe("schemas", () => {
  it("requires every field for a new super admin", () => {
    expect(createSuperAdminSchema.safeParse(input).success).toBe(true);
    expect(createSuperAdminSchema.safeParse({ ...input, username: "A!" }).success).toBe(false);
    expect(createSuperAdminSchema.safeParse({ ...input, password: "short" }).success).toBe(false);
  });
  it("trims the name and refuses a blank one", () => {
    expect(profileNameSchema.parse({ name: "  Hannah  " })).toEqual({ name: "Hannah" });
    expect(profileNameSchema.safeParse({ name: "   " }).success).toBe(false);
  });
});
