# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Production build of the Meat Shop delivery and ordering platform (client: Jovanne's Meat Shop, built by LAP I.T. Solutions). Next.js 16 (App Router) + React 19, Prisma 7 on PostgreSQL (Neon), Better Auth, Zod 4, TanStack Query, Tailwind 4 + shadcn/ui. Specs and decisions live in `docs/` (`TECH-STACK.md`, `PHASE-0-CHECKLIST.md`, `superpowers/specs|plans/`). Node 22.x.

## Commands

```
npm run dev            # next dev (port 3000)
npm run dev:prod       # next dev -p 3100 (what e2e and .claude/launch.json use)
npm run build / start
npm run lint           # eslint
npm test               # vitest run (tests/unit/**/*.test.ts)
npx vitest run tests/unit/branch.test.ts      # single unit test file
npx vitest run -t "name"                      # single test by name
npm run test:e2e       # Playwright; needs a server already running on :3100 (no webServer configured)
npm run e2e:setup      # creates the two E2E test branches in the DB named by .env.local
npm run db:generate    # prisma generate (also runs on postinstall)
npm run db:validate
npm run psgc:import    # imports Philippine address data
npx prisma migrate dev / npx prisma db seed   # touch the real DB; see Database below
```

Env: copy `.env.example` to `.env.local`. `lib/env.ts` validates it with Zod (extra rules apply when `NODE_ENV=production`). The e2e tests and seed write to whatever database `.env.local` points at (the Neon dev DB), so check it first.

## Architecture

### Two codebases in one tree (important)
The repo started as a localStorage **prototype demo** and is being migrated page by page to the real database.
- **Prototype/legacy:** `context/store.tsx` (+ `lib/seed.ts`, `lib/logic.ts`, `types/index.ts`) holds a fake shared data set in `localStorage`, broadcast across tabs. Most of `app/(shop)`, `app/rider`, `components/shopper/*`, and most `app/internal/*` pages still read from it. `PRESENTER_GUIDE.md` and `start-demo.bat` belong to this demo.
- **Real (database-backed):** auth, and the Admin access screens (`app/internal/admin/{users,roles,permissions,actions}`). Migrate a prototype page by following that pattern, not by extending the store. `admin/branches` is being converted (see `docs/superpowers/specs/2026-12-05-branches-admin-design.md`).

### Layering for real features
`schema/` (Zod, shared by client forms and server) → `app/api/**/route.ts` (wrapped in `withApi` from `lib/http.ts`; throw `HttpError`) → `services/<area>/` (business rules, takes the acting `SessionUser`) → `prisma/helper/` (the only Prisma queries) → `lib/db.ts`. Server pages call services directly; client components use TanStack Query hooks in `hooks/` over `lib/api-client.ts` (`apiFetch`, `ApiError`) with keys from `constants/query-keys.ts`. Forms use React Hook Form + `zodResolver` with the components in `components/forms/`; tables use `components/data-table/`.

### Auth and authorization
- Better Auth (`lib/auth/auth.ts`, route `app/api/auth/[...all]`), email + password with required email verification; Argon2id hashing; Google sign-in is code-kept but off behind `GOOGLE_SIGNIN_ENABLED` flags.
- `proxy.ts` (Next 16 middleware) is only an optimistic cookie check, using `classifyPath` in `lib/route-access.ts`. Real checks: `requireInternal()` in staff layouts and `requirePermission(module, action)` in every admin API (`lib/rbac/can.ts`). New top-level staff/customer route segments must be added to the lists in `lib/route-access.ts`.
- RBAC is data-driven: Module × Action → Permission → Role (`RolePermission`). `userType` (`platform_admin`, `super_admin`, `branch_staff`, customer) must match the role's scope (`all_branches` / `own_branch`) or `can()` denies. Use `lib/rbac/branch.ts` (`canAccessBranch`, `branchWhere`) to limit queries to a user's branch. Actors can only grant permissions they hold and cannot manage roles wider than their own (`services/access/shared.ts`); the `theme` module is platform-admin only.
- Routes: `app/internal/*` back office (real folder, URL `/internal/...`), `app/rider/*` rider portal (`/rider/...`), `(shop)` customer storefront (no prefix). Login pages live in `(auth)` so they sit outside the guarded layouts: customer `/login` `/sign-up`, staff `/internal/login`, rider `/rider/login` (riders cannot sign up), each with its own forgot/reset pages. Login paths come from `constants/routes.ts`. `app/api/admin/*` = permission-guarded APIs. Wording: "Login" (log in) and "Sign up" only; never "sign in" or "register".

### Database
`prisma/schema.prisma` is the full ERD (~60 tables, idempotency keys). Prisma client is generated to `prisma/generated` (gitignored; import types from `prisma/generated/...`). App connects via the `pg` driver adapter with `DATABASE_URL` (pooled); migrations use `DIRECT_URL` (`prisma.config.ts` requires it only for migrate/db/studio commands). Seed (`prisma/seed.ts`, `seed-data.ts`) creates modules, actions, permissions, roles and the platform admin from `PLATFORM_ADMIN_EMAIL/PASSWORD`.

### Other conventions
- Imports in server code use relative paths (`../../lib/...`); `@/*` alias also exists.
- Emails are React Email templates in `components/email/`, sent via Resend (`lib/email/send.ts`).
- Use "Order Desk"/"Order Management", never "POS". Riders are the company's own only. Several modules (purchase orders, walk-in/phone orders, phone OTP) are off at launch per the spec.
- Unit tests mock the data layer; e2e tests create `e2e-...@example.test` users and `E2E*` roles and leave some rows behind in the dev DB.
