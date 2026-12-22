# App Content — Banners Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the Admin "App Content → Home / Banners" tab real (DB + RBAC + audit) and render active banners on the customer home.

**Architecture:** Layered like the Settings feature — Prisma model → helper → Zod schema → service (RBAC + audit) → API → TanStack hook → admin UI; plus a read path in `services/shop.ts` and a carousel on `app/(browse)/page.tsx`. New `content` RBAC module via the idempotent seed.

**Tech Stack:** Next.js 16 (App Router, Turbopack), Prisma 7 (Neon Postgres), Better Auth, Zod 4, TanStack Query, Tailwind 4, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-22-app-content-banners-design.md`

## Global Constraints

- All DB work (migrate, seed, db tests, e2e) runs on the Neon **`test`** branch via `node scripts/with-test-db.mjs ...`. **Never production.**
- **Stop for the user's approval** before applying the migration or re-running the seed, even on the test DB.
- Production apply (`prisma migrate deploy` + `prisma db seed`) is a separate user-driven step — not part of execution.
- **Stage only; no git commits** without separate approval. Exclude `next-env.d.ts` and `test-results/`.
- No `next build` / `.next` delete / branch switch while the port-3100 dev server runs.
- Copy: "login" / "log in", never "sign in".
- Audit every write: module `content`, entity `banner`, `entityId` = banner UUID.
- `href` values must be internal paths beginning with `/`.

## Review Focus

- Inactive or other-branch banners leaking onto the customer home → pinned in Task 8 (shop read) + Task 9 (home) tests.
- External/`javascript:` `href` accepted (open-redirect) → pinned in Task 3 (schema) test.
- Banner with a non-existent `branchId` written → pinned in Task 5 (service) test.
- Reorder producing duplicate/negative `sort`, unaudited → pinned in Task 5 test.
- Over-long title/subtitle not capped → pinned in Task 3 (schema) test.

---

## File Structure

- Create: `schema/banners.ts`, `prisma/helper/banner.ts`, `services/banners.ts`, `hooks/use-banners.ts`, `app/api/admin/banners/route.ts`, `app/api/admin/banners/[id]/route.ts`, `app/internal/admin/content/_components/banners-manager.tsx`, `app/(browse)/_components/banner-carousel.tsx`
- Modify: `prisma/schema.prisma` (Banner model + back-relations), `prisma/seed-data.ts` (MODULES += content), `constants/query-keys.ts`, `services/shop.ts` (listActiveBanners), `app/(browse)/page.tsx`, `app/internal/admin/content/page.tsx`
- Test: `tests/unit/seed-data.test.ts` (content module), `tests/unit/banners.test.ts` (schema), `tests/db/banners.db.test.ts`, `tests/e2e/banners.spec.ts`

---

### Task 1: Banner model + migration

**Files:** Modify `prisma/schema.prisma`; Create `prisma/migrations/<ts>_app_content_banners/migration.sql` (generated).

- [ ] **Step 1:** Add the `Banner` model from the spec, plus back-relations `banners Banner[] @relation("Banner_branch")` on `Branch` and `banners Banner[] @relation("Banner_updatedBy")` on `User`.
- [ ] **Step 2:** Run `node scripts/with-test-db.mjs npx prisma validate` — Expected: schema valid.
- [ ] **Step 3 (APPROVAL GATE):** Ask the user before applying. Then `node scripts/with-test-db.mjs npx prisma migrate dev --name app_content_banners`. Expected: migration created + applied to the test DB, client regenerated.
- [ ] **Step 4:** `node scripts/with-test-db.mjs npx tsx -e "import {prisma} from './lib/db'; prisma.banner.count().then(c=>{console.log('banners',c);process.exit()})"` — Expected: `banners 0`.
- [ ] **Step 5:** Stage `prisma/schema.prisma` + the new migration folder.

### Task 2: `content` RBAC module (seed)

**Files:** Modify `prisma/seed-data.ts`; Test `tests/unit/seed-data.test.ts`.

- [ ] **Step 1:** Write a failing test asserting `MODULES` contains `{ key: "content", name: "App content" }` and that `expandGrants("all_except_theme", MODULES, ACTIONS)` includes `["content","read"]`.
- [ ] **Step 2:** Run `npx vitest run tests/unit/seed-data.test.ts` — Expected: FAIL (no content module).
- [ ] **Step 3:** Add `{ key: "content", name: "App content" }` to `MODULES` (after `theme`).
- [ ] **Step 4:** Run the test — Expected: PASS.
- [ ] **Step 5 (APPROVAL GATE):** Ask the user, then reseed the test DB: `node scripts/with-test-db.mjs npx prisma db seed`. Expected: log shows one more module and more permissions/role-permissions; Admin role now holds `content:*`.
- [ ] **Step 6:** Stage `prisma/seed-data.ts` + the test.

### Task 3: Banner Zod schema

**Files:** Create `schema/banners.ts`; Test `tests/unit/banners.test.ts`.

**Interfaces — Produces:** `GRADIENTS: readonly {label,value}[]`, `bannerCreateSchema`, `bannerUpdateSchema` (partial), `reorderSchema` (`{ order: {id: uuid, sort: int>=0}[] }`), types `BannerCreate`, `BannerUpdate`.

- [ ] **Step 1:** Failing tests: title required and capped at 80; `subtitle` capped at 120; `color` must be one of the gradient tokens; `href` accepted only when it matches `/^\/[^\s]*$/` (reject `https://…`, `javascript:…`); `branchId` is a uuid or null; `active` defaults true.
- [ ] **Step 2:** `npx vitest run tests/unit/banners.test.ts` — Expected: FAIL (module missing).
- [ ] **Step 3:** Implement the schemas (reuse the demo gradient list for `GRADIENTS`; `color: z.enum(GRADIENTS.map(g=>g.value))`; `href: z.string().regex(/^\/[^\s]*$/).optional()`).
- [ ] **Step 4:** Run tests — Expected: PASS. **Step 5:** Stage both files.

### Task 4: Prisma helpers

**Files:** Create `prisma/helper/banner.ts`.

**Interfaces — Produces:**
- `listBannerRows()` → all banners, `orderBy: [{sort:'asc'},{createdAt:'asc'}]`, selecting banner fields + `branch: {select:{id,name,code}}`.
- `findActiveBanners(branchId: string)` → where `active && (branchId === null OR branchId === given)`, order by sort.
- `insertBanner(data)`, `updateBannerRow(id, data)`, `deleteBannerRow(id)`, `setBannerSort(id, sort)` (used in a `$transaction` for reorder), `maxBannerSort()`.

- [ ] **Step 1:** Implement helpers against `prisma.banner` (pattern: `prisma/helper/setting.ts`). No standalone test — exercised by Task 5's db test.
- [ ] **Step 2:** `npx tsc --noEmit` — Expected: exit 0. **Step 3:** Stage.

### Task 5: Service + audit

**Files:** Create `services/banners.ts`; Test `tests/db/banners.db.test.ts`.

**Interfaces — Consumes:** Task 3 schemas, Task 4 helpers, `requirePermission` is applied at the API layer; the service validates + writes + audits.
**Produces:** `listBanners(actor)`, `createBanner(actor, BannerCreate)`, `updateBanner(actor, id, BannerUpdate)`, `deleteBanner(actor, id)`, `reorderBanners(actor, order)`; internal `writeBannerAudit({userId, action, entityId, branchId, detail, oldValues?, newValues?})` resolving the `content` moduleId then `auditLog.create({ entity:'banner', entityId, ... })`.

- [ ] **Step 1:** Failing db tests on the test branch: create→readback; audit row written (`entity:'banner'`, matching `entityId`); `findActiveBanners` returns a global + same-branch banner but **not** an inactive one nor another branch's; create with a non-existent `branchId` rejected (P2003 → 400/validation); reorder updates sort and writes an audit row.
- [ ] **Step 2:** `node scripts/with-test-db.mjs npx vitest run tests/db/banners.db.test.ts` — Expected: FAIL (service missing).
- [ ] **Step 3:** Implement the service (pattern: `services/settings.ts`). Validate the `branchId` exists before insert (reuse a branch lookup) to turn FK errors into clean validation errors.
- [ ] **Step 4:** Run the db test — Expected: PASS. Clean up created rows in `afterAll`.
- [ ] **Step 5:** `npx tsc --noEmit` — Expected: 0. Stage.

### Task 6: Admin API routes

**Files:** Create `app/api/admin/banners/route.ts` (GET list, POST create), `app/api/admin/banners/[id]/route.ts` (PATCH update, DELETE, and PATCH `?reorder` or a POST `/banners/reorder` — builder's call, documented).

**Interfaces — Consumes:** Task 5 service. Each handler `withApi` + `requirePermission('content', <action>)`.

- [ ] **Step 1:** Add the API cases to `tests/e2e/banners.spec.ts`: signed-in admin POST creates a banner and GET lists it; POST with `color:'not-a-token'` → 400.
- [ ] **Step 2:** `node scripts/with-test-db.mjs npx playwright test tests/e2e/banners.spec.ts` — Expected: FAIL (routes missing). *(Requires `pnpm e2e:setup` once.)*
- [ ] **Step 3:** Implement the routes (pattern: `app/api/admin/settings/route.ts`). **Step 4:** Run — Expected: those cases PASS. **Step 5:** Stage.

### Task 7: Hook + query keys

**Files:** Create `hooks/use-banners.ts`; Modify `constants/query-keys.ts`.

**Interfaces — Produces:** `queryKeys.banners`; `useBanners()`, `useSaveBanner()` (POST/PATCH), `useDeleteBanner()`, `useReorderBanners()` — all invalidate `queryKeys.banners` (pattern: `hooks/use-settings.ts`).

- [ ] **Step 1:** Implement. **Step 2:** `npx tsc --noEmit` — Expected: 0. **Step 3:** Stage.

### Task 8: Admin UI (real Banners tab)

**Files:** Modify `app/internal/admin/content/page.tsx`; Create `app/internal/admin/content/_components/banners-manager.tsx`.

**Interfaces — Consumes:** Task 7 hook; `listBanners(actor)` for initial data; `listBranches()` for the branch select (filter `!code?.startsWith('LOC-')`, map `{id,name}`) as in `app/internal/admin/settings/page.tsx`.

- [ ] **Step 1:** Convert `content/page.tsx` to a server component: `requireInternal()`, `if (!(await can(actor,'content','read'))) redirect('/unauthorized')`, fetch banners + branches + `canEdit = can(actor,'content','update')`, render a client shell with the existing 4 tabs; the **Home** tab renders `<BannersManager banners branches canEdit/>`. The other three tabs keep their current demo components (extract them into client components unchanged).
- [ ] **Step 2:** Build `banners-manager.tsx` from the demo Home tab's Banners panel + live preview, driven by the hook: create/edit dialog (title, subtitle, emoji, gradient, **branch select**, optional link, active), reorder (sort via `useReorderBanners`), active toggle, delete (confirm). Keep the live phone preview reading the current list.
- [ ] **Step 3:** `npx tsc --noEmit` — Expected: 0.
- [ ] **Step 4:** Add the UI e2e case: create a banner in the admin UI, reload, assert it persists. Run `node scripts/with-test-db.mjs npx playwright test tests/e2e/banners.spec.ts` — Expected: PASS.
- [ ] **Step 5:** Stage.

### Task 9: Customer home carousel

**Files:** Modify `services/shop.ts` (+ `prisma/helper/shop.ts` if the query lives there), `app/(browse)/page.tsx`; Create `app/(browse)/_components/banner-carousel.tsx`.

**Interfaces — Produces:** `listActiveBanners(branchId: string): Promise<BannerView[]>` where `BannerView = {id,title,subtitle,color,emoji,href}` (via Task 4 `findActiveBanners`).

- [ ] **Step 1:** Add to `tests/e2e/banners.spec.ts`: seed one active global banner via API, load `/`, assert its title is visible; set it inactive, reload, assert it is gone.
- [ ] **Step 2:** Run that case — Expected: FAIL (no carousel).
- [ ] **Step 3:** Implement `listActiveBanners`, the `<BannerCarousel>` (gradient cards; wrap in a `<Link href={href}>` only when `href` is set), and insert it in `(browse)/page.tsx` between `<Hero/>` and the category section, rendered only when `banners.length > 0`.
- [ ] **Step 4:** Run the case — Expected: PASS.
- [ ] **Step 5:** `npx tsc --noEmit` → 0; run the full `tests/e2e/banners.spec.ts` + `tests/db/banners.db.test.ts` green. Stage.

---

## Done when

All four test files green on the test DB, `tsc` clean, everything staged. The production
migration + reseed (and committing/pushing/PR) are separate, user-approved steps after review.
