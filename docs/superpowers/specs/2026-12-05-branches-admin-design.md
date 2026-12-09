# Branches admin screen (real database) — short design

Date: 2026-12-05 · App: freshmart-production · Size: small change

## Why
Add user needs a branch for branch staff, but the database has 0 branches. The current
Admin → Branches page is prototype leftover that saves only in the browser. A Super Admin
must be able to add and edit branches that are saved in the database.

## Goals
- Super Admin can **list, add and edit** branches, saved in the database.
- Adding a branch respects the **plan limit** `branches` (decided by Bea: enforce it).
- Add user then shows the new branches in its Branch list.

## Non-goals
- Branch address (the `addressId` link stays empty; it becomes required in Phase 1).
- Delivery zones, branch products, maps, branch stats (old prototype page extras).
- A real Plan limits screen (the current one is also browser-only; follow-up).
- Hard delete. Orders and staff link to a branch, so "remove" = status **closed**.

## Approaches
1. **Follow the Actions screen pattern (picked):** API route + service + Prisma helper +
   Zod schema + TanStack Query hook + data table + react-hook-form dialog. Same as the
   reference screen, so it stays consistent with the foundation.
2. Server actions: ruled out; the team chose API routes + TanStack Query (Dec 2, Raymond).
3. Keep the prototype page and sync it to the DB: ruled out; it is built on the browser
   store and would carry many fields the database does not have.

## Design
- **Schema** (`schema/branch.ts`): code (2–20, letters/digits/dash, saved uppercase, unique),
  name, phone, email (optional), opening hours (optional), status (active/paused/closed),
  delivery on/off, pickup on/off, pickup instructions (optional).
- **Prisma helper** `prisma/helper/branch.ts`; **service** `services/branches.ts`.
- **API**: `GET/POST /api/admin/branches`, `PATCH /api/admin/branches/[id]`, guarded by
  `requirePermission("branches", "read" | "create" | "update")`.
- **Plan limit**: on create, count branches whose status is not `closed`; if that count is
  already ≥ the `branches` plan limit → 409 "Plan limit reached: N branch(es). Ask the
  platform owner to raise it." No limit row = no limit. Re-opening a closed branch
  (closed → active/paused) is checked the same way. *(Builder's call: closed branches do
  not count.)*
- **Scope**: only all-branch / platform users can create or edit (branch staff get 403).
- **Duplicate code** → 409 shown on the Code field.
- **Page**: `app/(protected)/admin/branches/page.tsx` replaced by a server page + client
  manager: table (code, name, phone, status, delivery, pickup) with Add and Edit dialogs.
- **Tests**: Vitest/unit for the schema and limit rule if the project has them; otherwise
  manual check in the browser (add, duplicate code, limit reached, edit, Add user lists it).

## Raising the limit for "Digos Branch 2"
The seed sets the limit to 1. Until a real Plan limits screen exists, raise it to 2 in the
dev database with Prisma Studio (`plan_limits` → `branches` → 2), or ask Claude to run a
one-row update after approval.
