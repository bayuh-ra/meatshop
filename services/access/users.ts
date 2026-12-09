import { auth } from "../../lib/auth/auth";
import { VERIFIED_CALLBACK } from "../../constants/auth";
import type { RoleScope, UserStatus, UserType } from "../../prisma/generated/enums";
import type { CreateInternalUserInput, UpdateInternalUserInput } from "../../schema/access";
import { createUserWithPassword } from "../../lib/auth/create-user";
import type { SessionUser } from "../../lib/auth/session";
import { branchWhere } from "../../lib/rbac/branch";
import { findRoleForAssign, findRoleOptions } from "../../prisma/helper/role";
import { findBranchById, findBranchOptions, findInternalUsers, findUserForUpdate, updateUserIfUnchanged } from "../../prisma/helper/user";
import { HttpError } from "../../lib/http";
import { heldPermissionIds } from "./shared";

// The shop's own staff. LAP IT's super_admin accounts live in /platform, never in the shop's Users.
const INTERNAL_TYPES: UserType[] = ["admin", "branch_staff"];

// platform > all_branches > own_branch
const SCOPE_RANK: Record<RoleScope, number> = { platform: 3, all_branches: 2, own_branch: 1 };
// The role scope each assignable user type must carry, so can() never sees a mismatched user.
const SCOPE_FOR_TYPE: Partial<Record<UserType, RoleScope>> = { admin: "all_branches", branch_staff: "own_branch" };

function actorRank(actor: SessionUser): number {
  if (actor.userType === "super_admin") return SCOPE_RANK.platform;
  return actor.roleScope ? SCOPE_RANK[actor.roleScope] : 0;
}

const forbidden = (message = "Not allowed") => new HttpError(403, "FORBIDDEN", message);
const invalid = (field: string, message: string) => new HttpError(400, "VALIDATION", message, { [field]: [message] });

// Checks the role exists, is not wider than the actor's own, fits the target user type and grants nothing the actor lacks.
async function assertAssignableRole(actor: SessionUser, roleId: string, userType: UserType): Promise<void> {
  const role = await findRoleForAssign(roleId);
  if (!role) throw invalid("roleId", "Role not found");
  if (SCOPE_RANK[role.scope] > actorRank(actor)) throw forbidden("You cannot assign a role wider than your own");
  if (role.scope !== SCOPE_FOR_TYPE[userType]) throw invalid("roleId", "This role does not fit the selected user type");
  // Scope alone is not enough: the role must not carry permissions the actor lacks (privilege escalation).
  const held = await heldPermissionIds(actor);
  if (held !== "all" && role.rolePermissions.some((rp) => !held.has(rp.permissionId))) {
    throw forbidden("You cannot assign a role with permissions you do not hold yourself");
  }
}

async function assertBranchExists(branchId: string): Promise<void> {
  const branch = await findBranchById(branchId);
  if (!branch) throw invalid("branchId", "Branch not found");
}

export async function listInternalUsers(actor: SessionUser) {
  return findInternalUsers(INTERNAL_TYPES, branchWhere(actor));
}

// Roles and branches the actor may pick from in the user form.
export async function getUserFormOptions(actor: SessionUser) {
  const rank = actorRank(actor);
  const scopes = (Object.keys(SCOPE_RANK) as RoleScope[]).filter((s) => s !== "platform" && SCOPE_RANK[s] <= rank);
  const [roles, branches] = await Promise.all([
    findRoleOptions(scopes),
    findBranchOptions(actor.userType === "branch_staff" ? actor.branchId : null),
  ]);
  return { roles, branches };
}

export async function createInternalUser(actor: SessionUser, input: CreateInternalUserInput): Promise<{ id: string }> {
  const branchId = input.userType === "branch_staff" ? (input.branchId ?? null) : null;

  if (actor.userType === "branch_staff") {
    if (input.userType !== "branch_staff") throw forbidden("You can only add staff to your own branch");
    if (!actor.branchId || branchId !== actor.branchId) throw forbidden("You can only add staff to your own branch");
  }
  await assertAssignableRole(actor, input.roleId, input.userType);
  if (branchId) await assertBranchExists(branchId);

  const { userId } = await createUserWithPassword({
    email: input.email,
    username: input.username,
    password: input.password,
    name: input.name,
    userType: input.userType,
    roleId: input.roleId,
    branchId,
    createdById: actor.id,
  });

  // The invite is the verification email (see lib/auth/verification-email.ts). It never
  // contains the password; the user asks their admin for it.
  try {
    await auth.api.sendVerificationEmail({ body: { email: input.email, callbackURL: VERIFIED_CALLBACK } });
  } catch (err) {
    console.error("[users] failed to send staff invite email", err);
  }
  return { id: userId };
}

type UpdateOpts = { canDelete?: boolean; allowDeactivate?: boolean };

// PATCH path: cannot deactivate (that is DELETE, users:delete) and can reactivate a
// deactivated user only with users:delete.
export function updateInternalUser(actor: SessionUser, id: string, input: UpdateInternalUserInput, opts: { canDelete?: boolean } = {}) {
  return applyUpdate(actor, id, input, { canDelete: opts.canDelete });
}

async function applyUpdate(actor: SessionUser, id: string, input: UpdateInternalUserInput | { status: UserStatus }, opts: UpdateOpts): Promise<{ id: string }> {
  const target = await findUserForUpdate(id);
  if (!target || target.userType === "customer") throw new HttpError(404, "NOT_FOUND", "User not found");
  if (target.userType === "super_admin") throw forbidden("Super admins cannot be changed here");

  if (actor.userType === "branch_staff") {
    if (target.userType !== "branch_staff" || !actor.branchId || target.branchId !== actor.branchId) throw forbidden();
  }
  // An account LAP IT suspended stays locked: only /platform can reactivate (or otherwise re-status) it.
  if (input.status !== undefined && target.suspendedByPlatform) {
    throw forbidden("Suspended by LAP IT. Only LAP IT can change this account's status.");
  }
  if (input.status === "deactivated" && !opts.allowDeactivate) throw forbidden("Use the delete action to deactivate a user");
  // Any status change on a deactivated user (not only to active) needs users:delete, so
  // deactivated -> suspended -> active cannot bypass it.
  if (input.status !== undefined && target.status === "deactivated" && !opts.canDelete) {
    throw forbidden("Changing the status of a deactivated user requires delete permission");
  }
  if (target.role && SCOPE_RANK[target.role.scope] > actorRank(actor)) throw forbidden();

  if (target.id === actor.id && ("roleId" in input || "branchId" in input || input.status !== undefined)) {
    throw forbidden("You cannot change your own role, status or branch");
  }

  const data: { name?: string; roleId?: string; branchId?: string; status?: UserStatus } = {};
  if ("name" in input && input.name !== undefined) data.name = input.name;

  if ("roleId" in input && input.roleId !== undefined) {
    await assertAssignableRole(actor, input.roleId, target.userType);
    data.roleId = input.roleId;
  }

  if ("branchId" in input && input.branchId !== undefined) {
    if (target.userType !== "branch_staff") throw invalid("branchId", "Only branch staff belong to a branch");
    if (actor.userType === "branch_staff" && input.branchId !== actor.branchId) throw forbidden("You cannot move staff to another branch");
    await assertBranchExists(input.branchId);
    data.branchId = input.branchId;
  }

  if (input.status !== undefined) data.status = input.status;

  const endsSessions = data.status === "suspended" || data.status === "deactivated";
  // Guard on the values validated above so a concurrent change cannot slip in between check and write.
  // The write and the session deletion share one transaction: a 409 leaves nothing written, and
  // ending sessions makes a suspension apply at once.
  await updateUserIfUnchanged(
    id,
    { userType: target.userType, branchId: target.branchId, status: target.status, roleId: target.roleId, suspendedByPlatform: target.suspendedByPlatform },
    data,
    endsSessions,
    () => new HttpError(409, "CONFLICT", "The user changed while you were editing. Reload and try again."),
  );
  return { id };
}

export function deactivateInternalUser(actor: SessionUser, id: string) {
  return applyUpdate(actor, id, { status: "deactivated" }, { allowDeactivate: true, canDelete: true });
}
