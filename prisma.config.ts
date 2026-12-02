import { config } from "dotenv";
import { defineConfig } from "prisma/config";

// Prisma 7 does not load env files itself, so load .env.local explicitly.
config({ path: ".env.local", quiet: true });

// Migrations use the direct (non-pooled) connection; the app itself connects
// through the pg driver adapter with DATABASE_URL (see src/server/db.ts).
// `prisma validate` and `prisma generate` need no database, so they get a
// placeholder URL. Anything that touches a real database must have DIRECT_URL.
const needsDatabase = process.argv.some((arg) =>
  ["migrate", "db", "studio"].includes(arg),
);

if (needsDatabase && !process.env.DIRECT_URL) {
  throw new Error("DIRECT_URL is not set - add it to .env.local");
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations", seed: "tsx prisma/seed.ts" },
  datasource: {
    url:
      process.env.DIRECT_URL ??
      "postgresql://placeholder:placeholder@localhost:5432/placeholder",
  },
});
