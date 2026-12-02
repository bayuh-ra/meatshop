import { defineConfig } from "prisma/config";

// Migrations use the direct (non-pooled) connection; the app itself connects
// through the pg driver adapter with DATABASE_URL (see src/server/db.ts).
// The placeholder lets `prisma validate` and `prisma generate` run with no database.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: {
    url: process.env.DIRECT_URL ?? "postgresql://placeholder:placeholder@localhost:5432/placeholder",
  },
});
