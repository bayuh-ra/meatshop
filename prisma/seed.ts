// Idempotent seed: modules, CRUD actions, permissions, default roles, platform admin,
// feature flags, plan limits, theme and the Senior Citizen / PWD programs.
// Run with `npx prisma db seed` (command configured in prisma.config.ts).
// Must stay the first import: loads .env.local before env/db modules read process.env.
import "./load-env";

import { env } from "../lib/env";
import { normalizeEmail } from "../schema/auth";
import { createUserWithPassword } from "../lib/auth/create-user";
import { prisma } from "../lib/db";
import {
  ACTIONS, DEFAULT_ROLES, DEFAULT_THEME, FEATURE_FLAGS, MODULES, PLAN_LIMITS, SPECIAL_DISCOUNT_DEFAULTS, SPECIAL_DISCOUNT_PROGRAMS, expandGrants,
} from "./seed-data";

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

async function seedPlatformAdmin(platformAdminRoleId: string): Promise<"created" | "exists" | "verified" | "skipped"> {
  // `env` validates these (valid email, password of at least 12 characters) and
  // throws a clear error before anything is written if they are malformed.
  const email = env.PLATFORM_ADMIN_EMAIL;
  const password = env.PLATFORM_ADMIN_PASSWORD;
  if (!email || !password) {
    console.log("Skipping platform admin: set PLATFORM_ADMIN_EMAIL and PLATFORM_ADMIN_PASSWORD in .env.local to create it.");
    return "skipped";
  }

  const existing = await prisma.user.findUnique({ where: { email: normalizeEmail(email) } });
  if (existing) {
    // Sign-in now requires a verified email; the seeded platform admin is trusted.
    if (existing.userType === "platform_admin" && !existing.emailVerified) {
      await prisma.user.update({ where: { id: existing.id }, data: { emailVerified: true } });
      return "verified";
    }
    return "exists";
  }

  await createUserWithPassword({
    email,
    password,
    name: "Platform Admin",
    userType: "platform_admin",
    roleId: platformAdminRoleId,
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
  const admin = await seedPlatformAdmin(roleIds.get("Platform Admin")!);
  await seedStartingData();

  const [modules, actions, permissions, roles, rolePermissions, admins] = await Promise.all([
    prisma.module.count(),
    prisma.action.count(),
    prisma.permission.count(),
    prisma.role.count(),
    prisma.rolePermission.count(),
    prisma.user.count({ where: { userType: "platform_admin" } }),
  ]);
  const [flags, limits, programs] = await Promise.all([prisma.featureFlag.count(), prisma.planLimit.count(), prisma.specialDiscountProgram.count()]);
  console.log(
    `Seed complete: ${modules} modules, ${actions} actions, ${permissions} permissions, ` +
      `${roles} roles, ${rolePermissions} role permissions, ${admins} platform admin(s) (admin step: ${admin}), ` +
      `${flags} feature flags, ${limits} plan limits, ${programs} special discount programs.`,
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
