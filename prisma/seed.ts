// Idempotent seed: modules, CRUD actions, permissions, default roles, super admin,
// feature flags, plan limits, theme and the Senior Citizen / PWD programs.
// Run with `npx prisma db seed` (command configured in prisma.config.ts).
// Must stay the first import: loads .env.local before env/db modules read process.env.
import "./load-env";

import { env } from "../lib/env";
import { normalizeEmail } from "../schema/auth";
import { createUserWithPassword } from "../lib/auth/create-user";
import { prisma } from "../lib/db";
import {
  ACTIONS, DEFAULT_ROLES, actionAppliesTo, DEFAULT_THEME, FEATURE_FLAGS, MODULES, PLAN_LIMITS, SPECIAL_DISCOUNT_DEFAULTS, SPECIAL_DISCOUNT_PROGRAMS, expandGrants,
} from "./seed-data";
import { seedPages, backfillPageAcceptances } from "./seed-pages";

async function seedReferenceData() {
  const moduleIds = new Map<string, string>();
  for (const [index, m] of MODULES.entries()) {
    const row = await prisma.module.upsert({
      where: { key: m.key },
      update: { name: m.name, sortOrder: index + 1 },
      create: { key: m.key, name: m.name, sortOrder: index + 1 },
    });
    moduleIds.set(m.key, row.id);
  }

  const actionIds = new Map<string, string>();
  for (const a of ACTIONS) {
    const row = await prisma.action.upsert({
      where: { key: a.key },
      update: { name: a.name, isSystem: true },
      create: { key: a.key, name: a.name, isSystem: true },
    });
    actionIds.set(a.key, row.id);
  }

  const permissionIds = new Map<string, string>(); // "module:action" -> id
  for (const m of MODULES) {
    for (const a of ACTIONS) {
      if (!actionAppliesTo(a.key, m.key)) continue;
      const moduleId = moduleIds.get(m.key)!;
      const actionId = actionIds.get(a.key)!;
      const row = await prisma.permission.upsert({
        where: { moduleId_actionId: { moduleId, actionId } },
        update: {},
        create: { moduleId, actionId, description: `${m.key}: ${a.key}` },
      });
      permissionIds.set(`${m.key}:${a.key}`, row.id);
    }
  }

  const roleIds = new Map<string, string>();
  for (const r of DEFAULT_ROLES) {
    const role = await prisma.role.upsert({
      where: { name: r.name },
      update: {}, // never overwrite admin edits on re-run
      create: { name: r.name, scope: r.scope, isSystem: true },
    });
    roleIds.set(r.name, role.id);

    // Additive only: grants admins added later are never removed.
    const wanted = expandGrants(r.grants, MODULES, ACTIONS).map(
      ([moduleKey, actionKey]) => permissionIds.get(`${moduleKey}:${actionKey}`)!,
    );
    await prisma.rolePermission.createMany({
      data: wanted.map((permissionId) => ({ roleId: role.id, permissionId })),
      skipDuplicates: true,
    });
  }

  return roleIds;
}

async function seedSuperAdmin(superAdminRoleId: string): Promise<"created" | "exists" | "verified" | "username set" | "skipped"> {
  // `env` validates these (valid email, password of at least 12 characters) and
  // throws a clear error before anything is written if they are malformed.
  const email = env.SUPER_ADMIN_EMAIL;
  const password = env.SUPER_ADMIN_PASSWORD;
  const username = env.SUPER_ADMIN_USERNAME;
  if (!email || !password || !username) {
    console.log("Skipping super admin: set SUPER_ADMIN_EMAIL, SUPER_ADMIN_USERNAME and SUPER_ADMIN_PASSWORD in .env.local to create it.");
    return "skipped";
  }

  const existing = await prisma.user.findUnique({ where: { email: normalizeEmail(email) } });
  if (existing) {
    // Login is by username: a super admin made before usernames existed gets SUPER_ADMIN_USERNAME.
    if (existing.userType === "super_admin" && !existing.username) {
      await prisma.user.update({ where: { id: existing.id }, data: { username, emailVerified: true } });
      return "username set";
    }
    // Login requires a verified email; the seeded super admin is trusted.
    if (existing.userType === "super_admin" && !existing.emailVerified) {
      await prisma.user.update({ where: { id: existing.id }, data: { emailVerified: true } });
      return "verified";
    }
    return "exists";
  }

  await createUserWithPassword({
    email,
    username,
    password,
    name: "Super Admin",
    userType: "super_admin",
    roleId: superAdminRoleId,
    emailVerified: true,
  });
  return "created";
}

// Platform and shop starting data. Existing rows are left as they are (admins may have changed them).
async function seedStartingData() {
  for (const f of FEATURE_FLAGS) {
    await prisma.featureFlag.upsert({ where: { key: f.key }, update: {}, create: f });
  }
  for (const l of PLAN_LIMITS) {
    await prisma.planLimit.upsert({ where: { key: l.key }, update: {}, create: l });
  }
  if ((await prisma.themeSetting.count()) === 0) await prisma.themeSetting.create({ data: DEFAULT_THEME });
  const today = new Date(new Date().toISOString().slice(0, 10));
  for (const p of SPECIAL_DISCOUNT_PROGRAMS) {
    await prisma.specialDiscountProgram.upsert({
      where: { code: p.code },
      update: {},
      create: { ...p, ...SPECIAL_DISCOUNT_DEFAULTS, effectiveFrom: today },
    });
  }
}

async function main() {
  const roleIds = await seedReferenceData();
  const admin = await seedSuperAdmin(roleIds.get("Super Admin")!);
  await seedStartingData();
  await seedPages();
  const grandfathered = await backfillPageAcceptances();

  const [modules, actions, permissions, roles, rolePermissions, admins] = await Promise.all([
    prisma.module.count(),
    prisma.action.count(),
    prisma.permission.count(),
    prisma.role.count(),
    prisma.rolePermission.count(),
    prisma.user.count({ where: { userType: "super_admin" } }),
  ]);
  const [flags, limits, programs, pages] = await Promise.all([prisma.featureFlag.count(), prisma.planLimit.count(), prisma.specialDiscountProgram.count(), prisma.page.count()]);
  console.log(
    `Seed complete: ${modules} modules, ${actions} actions, ${permissions} permissions, ` +
      `${roles} roles, ${rolePermissions} role permissions, ${admins} super admin(s) (admin step: ${admin}), ` +
      `${flags} feature flags, ${limits} plan limits, ${programs} special discount programs, ` +
      `${pages} static pages (${grandfathered} customer acceptances backfilled).`,
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
