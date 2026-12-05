# Branches Admin (real database) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Super Admin can list, add and edit branches stored in the database, with the `branches` plan limit enforced.

**Architecture:** Same layering as the Actions screen: Zod schema → Prisma helper (queries only) → service (rules) → API route (`withApi` + `requirePermission`) → TanStack Query hook → server page + client manager with data table and react-hook-form dialog.

**Tech Stack:** Next.js 16, Prisma 7, Zod 4, TanStack Query + Table v8, react-hook-form, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-05-branches-admin-design.md`

## Global Constraints

- No address, delivery zones, maps or stats; no hard delete ("remove" = status `closed`).
- Permission module key: `branches`; actions `read` / `create` / `update`.
- Only actors with rank ≥ `all_branches` (super_admin, platform_admin) may create/update (`assertCanWriteGlobalAccess` style; 403 otherwise).
- Plan limit key `branches` in `plan_limits`; no row = no limit. Closed branches do not count.
- Limit message: `Plan limit reached: {N} branch(es). Ask the platform owner to raise it.` (HTTP 409, code `PLAN_LIMIT`).
- Duplicate code: HTTP 409, code `DUPLICATE`, field error `{ code: ["Already exists"] }`.
- Branch code saved trimmed + uppercase.

## Review Focus

1. Re-opening a closed branch (closed → active/paused) when at the limit must be blocked like a create.
2. Editing an open branch's other fields while at the limit must still work (no false limit error).
3. Lower-case or spaced code input (`dgs-1 `) saves as `DGS-1` and still hits the duplicate check.
4. Empty optional fields (email, opening hours, pickup instructions) save as `null`, not `""`.
5. Branch staff (Branch Manager) calling POST/PATCH gets 403 even if a role grant were added later.

Each of these has a test in Task 1.

---

### Task 1: Schema, Prisma helper and service (rules + limit)

**Files:**
- Create: `schema/branch.ts`
- Create: `prisma/helper/branch.ts`
- Create: `services/branches.ts`
- Test: `tests/unit/branches.test.ts` (mock `../../lib/db` like `tests/unit/access-services.test.ts`)

**Interfaces:**
- Produces:
  - `branchSchema` (create) and `updateBranchSchema` (= `branchSchema.partial()` + refine "Nothing to update"); `type BranchInput = z.infer<typeof branchSchema>`, `type UpdateBranchInput`.
    Fields: `code` (trim, 2–20, regex `/^[A-Za-z0-9-]+$/` "Use letters, digits or dashes", transform uppercase), `name` (`z.string().trim().min(1, "Required").max(100)`, same rule as `nameSchema` in `schema/access.ts`, which is not exported), `phone` (trim, 5–30), `email` (optional, empty → undefined, else email), `openingHours` (optional, max 100), `status` (`z.enum(["active","paused","closed"])`, default `"active"`), `deliveryEnabled` / `pickupEnabled` (boolean, default `false`), `pickupInstructions` (optional, max 300).
  - Helper: `findBranches()`, `findBranchById(id)`, `countOpenBranches(tx?)` (status ≠ closed), `findPlanLimit(key)`, `insertBranch(data)`, `updateBranchRow(id, data)`.
  - Service: `listBranches(): Promise<BranchRow[]>`, `createBranch(actor: SessionUser, input: BranchInput): Promise<{ id: string }>`, `updateBranch(actor: SessionUser, id: string, input: UpdateBranchInput): Promise<{ id: string }>`.
  - `type BranchRow = { id; code; name; phone; email: string|null; openingHours: string|null; status: "active"|"paused"|"closed"; deliveryEnabled; pickupEnabled; pickupInstructions: string|null }` in `types/branch.ts`.

- [ ] **Step 1: Write failing tests** in `tests/unit/branches.test.ts`:
  - `branchSchema` uppercases and trims code: parse `{ code: " dgs-1 ", name: "Digos", phone: "082-553-1001" }` → `code === "DGS-1"`, `status === "active"`, `deliveryEnabled === false`.
  - rejects code `"a"` and `"DG S"`.
  - `updateBranchSchema.safeParse({}).success === false`.
  - `createBranch(superAdmin, …)` with limit row `{ value: 1 }` and `countOpenBranches` → 0 calls `branch.create` with `email: null, openingHours: null, pickupInstructions: null` when those are omitted; returns `{ id }`.
  - `createBranch` with limit 1 and open count 1 → rejects with `HttpError` status 409, code `PLAN_LIMIT`, message `Plan limit reached: 1 branch(es). Ask the platform owner to raise it.`
  - `createBranch` with no limit row and open count 5 → succeeds.
  - `createBranch` with `status: "closed"` at the limit → succeeds (closed does not count).
  - `createBranch` when `branch.create` throws P2002 → 409 `DUPLICATE` with fields `{ code: ["Already exists"] }`.
  - `createBranch(managerA, …)` and `updateBranch(managerA, …)` → 403.
  - `updateBranch` on a closed branch with `{ status: "active" }` at the limit → 409 `PLAN_LIMIT`.
  - `updateBranch` on an active branch with `{ name: "New" }` at the limit → succeeds.
  - `updateBranch` unknown id → 404.
- [ ] **Step 2: Run** `npx vitest run tests/unit/branches.test.ts` — expect FAIL (modules missing).
- [ ] **Step 3: Implement** schema, helper and service. Limit check + insert/update run inside `prisma.$transaction(async (tx) => …)`. Re-open = existing status `closed` and new status not `closed`. Use `forbidden`, `notFound`, `isUniqueViolation` from `services/access/shared.ts`; `HttpError` from `lib/http`.
- [ ] **Step 4: Run** `npx vitest run tests/unit/branches.test.ts` — expect PASS; then `npm test` — all pass.
- [ ] **Step 5: Commit** `feat(branches): branch schema, service and plan-limit rule`.

### Task 2: API routes

**Files:**
- Create: `app/api/admin/branches/route.ts` — `GET` (`requirePermission("branches","read")` → `{ branches }`), `POST` (`"create"`, parse `branchSchema`, 201).
- Create: `app/api/admin/branches/[id]/route.ts` — `PATCH` (`"update"`, validate id with `idSchema`, parse `updateBranchSchema`).

**Interfaces:** Consumes Task 1 service + schemas. Produces the HTTP contract above.

- [ ] **Step 1:** Write both routes, copying the shape of `app/api/admin/actions/route.ts` and `[id]/route.ts`.
- [ ] **Step 2: Run** `npx tsc --noEmit` — expect no errors.
- [ ] **Step 3: Commit** `feat(branches): admin branches API`.

### Task 3: Hook and screen

**Files:**
- Modify: `constants/query-keys.ts` — add `branches: ['admin', 'branches'] as const`.
- Create: `hooks/use-branches.ts` — `useBranches(initial?: BranchRow[])`, `useCreateBranch()`, `useUpdateBranch()` (both invalidate `queryKeys.branches` and `queryKeys.users`).
- Replace: `app/(protected)/admin/branches/page.tsx` — server page: `requireInternal()`, redirect `/unauthorized` without `branches:read`, load `listBranches()`, `can(...,'create')`, `can(...,'update')`; render `<DashboardLayout title="Branches" eyebrow="Administration" hideBranch>` + `<BranchesManager branches perms />`.
- Create: `app/(protected)/admin/branches/_components/branches-manager.tsx` — data table (columns: Code, Name, Phone, Status pill, Delivery, Pickup, Edit button) + "Add branch" button (hidden without create).
- Create: `app/(protected)/admin/branches/_components/branch-form.tsx` — dialog form with all spec fields; maps API errors with `applyApiError` (`lib/form-errors.ts`); `PLAN_LIMIT` / other errors shown via `FormError`.

- [ ] **Step 1:** Implement, following `actions-manager.tsx` for table/dialog/hook usage.
- [ ] **Step 2: Run** `npx tsc --noEmit` and `npm run lint` — expect clean.
- [ ] **Step 3: Commit** `feat(branches): real Branches admin screen`.

### Task 4: Verify in the browser

- [ ] **Step 1:** With dev server on :3100, signed in as Super Admin: open `/admin/branches` — empty table, Add branch visible.
- [ ] **Step 2:** Add `DGS-1` "Digos branch" — appears in table.
- [ ] **Step 3:** Add a second open branch — "Plan limit reached: 1 branch(es)…" shown.
- [ ] **Step 4:** Add `dgs-1` again (status closed) — "Already exists" on Code.
- [ ] **Step 5:** Open Admin → Users → Add user — "Digos branch" is in the Branch list.
- [ ] **Step 6 (needs Bea's approval):** raise `plan_limits.branches` to 2 on the **dev** DB, then add "Digos Branch 2".
