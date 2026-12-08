// Creates what the e2e tests need on the Neon "test" branch:
//  - the two test branches ("E2E Branch A" and "E2E Branch B"),
//  - a shop admin (user type admin, role "Admin") from E2E_SHOP_ADMIN_* in .env.test.local. The seeded
//    super admin is LAP IT's platform account and is kept out of /internal, so shop tests need their own admin.
// Safe to run again. Run it against the test branch only:
//   node scripts/with-test-db.mjs "pnpm e2e:setup"
// Must stay the first import: loads .env.local before env/db modules read process.env.
import "../prisma/load-env";

import { prisma } from "../lib/db";
import { createUserWithPassword } from "../lib/auth/create-user";

const BRANCHES = [
  { code: "E2E-A", name: "E2E Branch A" },
  { code: "E2E-B", name: "E2E Branch B" },
];

async function main() {
  for (const b of BRANCHES) {
    await prisma.branch.upsert({
      where: { code: b.code },
      update: { name: b.name },
      create: { code: b.code, name: b.name, phone: "000-0000", status: "active", deliveryEnabled: false, pickupEnabled: false },
    });
    console.log(`Branch ready: ${b.name} (${b.code})`);
  }
  await ensureShopAdmin();
}

async function ensureShopAdmin() {
  const username = process.env.E2E_SHOP_ADMIN_USERNAME;
  const email = process.env.E2E_SHOP_ADMIN_EMAIL;
  const password = process.env.E2E_SHOP_ADMIN_PASSWORD;
  if (!username || !email || !password) {
    console.log("Skipping the e2e shop admin: set E2E_SHOP_ADMIN_USERNAME, _EMAIL and _PASSWORD.");
    return;
  }
  if (await prisma.user.findUnique({ where: { username } })) {
    console.log(`Shop admin ready: ${username}`);
    return;
  }
  const role = await prisma.role.findFirstOrThrow({ where: { name: "Admin", scope: "all_branches" } });
  await createUserWithPassword({ email, username, password, name: "E2E Shop Admin", userType: "admin", roleId: role.id, emailVerified: true });
  console.log(`Shop admin created: ${username}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
