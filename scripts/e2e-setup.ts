// Creates the two test branches the e2e tests need ("E2E Branch A" and "E2E Branch B").
// Phase 0 has no branch admin screen, so this is the only way to get them.
// Safe to run again: it upserts by branch code. Run it yourself, once, against the DEV database:
//   npm run e2e:setup
// Must stay the first import: loads .env.local before env/db modules read process.env.
import "../prisma/load-env";

import { prisma } from "../lib/db";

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
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
