import type { RoleScope } from "../../generated/prisma/enums";
import type { RoleInput, UpdateRoleInput } from "../../schemas/access";
import type { SessionUser } from "../auth/session";
import { prisma } from "../db";
import { HttpError } from "../http";
import { actorRank, assertCanTouchTheme, forbidden, invalid, isUniqueViolation, notFound, SCOPE_RANK, THEME_MODULE } from "./shared";

const SCOPES = Object.keys(SCOPE_RANK) as RoleScope[];
const duplicateName = () => new HttpError(409, "DUPLICATE", "A role with this name already exists", { name: ["Already exists"] });
const inUse = () => new HttpError(409, "ROLE_IN_USE", "This role is assigned to users. Reassign them first.");

export async function listRoles(actor: SessionUser) {
  const rank = actorRank(actor);
  const roles = await prisma.role.findMany({
    select: { id: true, name: true, description: true, scope: true, isSystem: true, _count: { select: { users: true, rolePermissions: true } } },
    orderBy: [{ isSystem: "desc" }, { name: "asc" }],
  });
  return roles.map((r) => ({ ...r, manageable: SCOPE_RANK[r.scope] <= rank }));
}

// Ids of the permissions the actor holds themselves (a platform admin holds all).
async function heldPermissionIds(actor: SessionUser): Promise<Set<string> | "all"> {
  if (actor.userType === "platform_admin") return "all";
  if (!actor.roleId) return new Set();
  const rows = await prisma.rolePermission.findMany({ where: { roleId: actor.roleId }, select: { permissionId: true } });
  return new Set(rows.map((r) => r.permissionId));
}

// Everything the role page needs: the role (or null for a new one), the module x action matrix and what this actor may tick.
export async function getRoleEditorData(actor: SessionUser, roleId: string | null) {
  const role = roleId
    ? await prisma.role.findUnique({
        where: { id: roleId },
        select: { id: true, name: true, description: true, scope: true, isSystem: true, rolePermissions: { select: { permissionId: true } } },
      })
    : null;
  if (roleId && !role) throw notFound("Role");
  if (role && SCOPE_RANK[role.scope] > actorRank(actor)) throw forbidden("You cannot manage a role wider than your own");

  const [modules, actions, permissions, held] = await Promise.all([
    prisma.module.findMany({ select: { id: true, key: true, name: true }, orderBy: { sortOrder: "asc" } }),
    prisma.action.findMany({ select: { id: true, key: true, name: true }, orderBy: [{ isSystem: "desc" }, { key: "asc" }] }),
    prisma.permission.findMany({ select: { id: true, moduleId: true, actionId: true } }),
    heldPermissionIds(actor),
  ]);
  const themeModuleIds = new Set(modules.filter((m) => m.key === THEME_MODULE).map((m) => m.id));
  const isPlatform = actor.userType === "platform_admin";
  // grantable: may be newly ticked. locked: may be neither ticked nor unticked (theme, or not held by the actor).
  const grantableIds = permissions
    .filter((p) => (isPlatform || !themeModuleIds.has(p.moduleId)) && (held === "all" || held.has(p.id)))
    .map((p) => p.id);
  const lockedIds = isPlatform ? [] : permissions.filter((p) => themeModuleIds.has(p.moduleId) || (held !== "all" && !held.has(p.id))).map((p) => p.id);
  const scopes = SCOPES.filter((s) => SCOPE_RANK[s] <= actorRank(actor));

  return {
    role: role && { id: role.id, name: role.name, description: role.description, scope: role.scope, isSystem: role.isSystem, permissionIds: role.rolePermissions.map((r) => r.permissionId) },
    modules, actions, permissions, grantableIds, lockedIds, scopes,
  };
}

// Looks the ids up and checks the actor may grant the ones being added and revoke the ones being removed.
async function assertPermissionChange(actor: SessionUser, added: string[], removed: string[]): Promise<void> {
  const ids = [...added, ...removed];
  if (ids.length === 0) return;
  const rows = await prisma.permission.findMany({ where: { id: { in: ids } }, select: { id: true, module: { select: { key: true } } } });
  const byId = new Map(rows.map((r) => [r.id, r.module.key]));
  if (added.some((x) => !byId.has(x))) throw invalid("permissionIds", "One or more permissions do not exist");
  for (const x of ids) assertCanTouchTheme(actor, byId.get(x) ?? "");
  // Granting and revoking both need the actor to hold the permission, so peers cannot strip grants they do not control.
  const held = await heldPermissionIds(actor);
  if (held !== "all" && ids.some((x) => !held.has(x))) throw forbidden("You can only grant or remove permissions you hold yourself");
}

export async function createRole(actor: SessionUser, input: RoleInput): Promise<{ id: string }> {
  if (SCOPE_RANK[input.scope] > actorRank(actor)) throw forbidden("You cannot create a role wider than your own");
  const permissionIds = [...new Set(input.permissionIds)];
  await assertPermissionChange(actor, permissionIds, []);
  try {
    return await prisma.$transaction(async (tx) => {
      const role = await tx.role.create({
        data: { name: input.name, description: input.description || null, scope: input.scope, isSystem: false, createdById: actor.id },
        select: { id: true },
      });
      if (permissionIds.length > 0) {
        await tx.rolePermission.createMany({ data: permissionIds.map((permissionId) => ({ roleId: role.id, permissionId, grantedById: actor.id })) });
      }
      return { id: role.id };
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw duplicateName();
    throw err;
  }
}

export async function updateRole(actor: SessionUser, id: string, input: UpdateRoleInput): Promise<{ id: string }> {
  const role = await prisma.role.findUnique({
    where: { id },
    select: { id: true, name: true, scope: true, isSystem: true, rolePermissions: { select: { permissionId: true } }, _count: { select: { users: true } } },
  });
  if (!role) throw notFound("Role");
  const rank = actorRank(actor);
  if (SCOPE_RANK[role.scope] > rank) throw forbidden("You cannot edit a role wider than your own");
  if (input.scope && SCOPE_RANK[input.scope] > rank) throw forbidden("You cannot make a role wider than your own");

  const renames = input.name !== undefined && input.name !== role.name;
  const rescopes = input.scope !== undefined && input.scope !== role.scope;
  if (role.isSystem && (renames || rescopes)) throw new HttpError(409, "SYSTEM_ROLE", "The name and scope of a system role cannot be changed");
  // Users of a different type would end up with a mismatched scope.
  if (rescopes && role._count.users > 0) throw inUse();

  const current = new Set(role.rolePermissions.map((r) => r.permissionId));
  const wanted = input.permissionIds ? new Set(input.permissionIds) : current;
  const added = [...wanted].filter((x) => !current.has(x));
  const removed = [...current].filter((x) => !wanted.has(x));
  await assertPermissionChange(actor, added, removed);

  const data: { name?: string; description?: string | null; scope?: RoleScope } = {};
  if (input.name !== undefined) data.name = input.name;
  if (input.description !== undefined) data.description = input.description || null;
  if (input.scope !== undefined) data.scope = input.scope;

  try {
    await prisma.$transaction(async (tx) => {
      if (Object.keys(data).length > 0) await tx.role.update({ where: { id }, data });
      if (removed.length > 0) await tx.rolePermission.deleteMany({ where: { roleId: id, permissionId: { in: removed } } });
      if (added.length > 0) await tx.rolePermission.createMany({ data: added.map((permissionId) => ({ roleId: id, permissionId, grantedById: actor.id })), skipDuplicates: true });
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw duplicateName();
    throw err;
  }
  return { id };
}

export async function deleteRole(actor: SessionUser, id: string): Promise<{ id: string }> {
  const role = await prisma.role.findUnique({ where: { id }, select: { id: true, scope: true, isSystem: true, _count: { select: { users: true } } } });
  if (!role) throw notFound("Role");
  if (SCOPE_RANK[role.scope] > actorRank(actor)) throw forbidden("You cannot delete a role wider than your own");
  if (role._count.users > 0) throw inUse();
  if (role.isSystem) throw new HttpError(409, "SYSTEM_ROLE", "System roles cannot be deleted");
  // Atomic: deletes only while no user holds the role (User.role is SetNull, so the database
  // would not stop a user assigned between the check above and this delete).
  const { count } = await prisma.role.deleteMany({ where: { id, isSystem: false, users: { none: {} } } });
  if (count === 0) {
    const now = await prisma.role.findUnique({ where: { id }, select: { _count: { select: { users: true } } } });
    if (!now) throw notFound("Role");
    if (now._count.users > 0) throw inUse();
    throw new HttpError(409, "CONFLICT", "The role changed while deleting. Reload and try again.");
  }
  return { id };
}
