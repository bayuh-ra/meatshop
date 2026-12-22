# App Content → Static pages (with re-acceptance) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the admin Static-pages tab real — editable Markdown pages customers read at real URLs, with deliberate version re-acceptance hard-blocking logged-in customers until they accept.

**Architecture:** Mirror the shipped Banners slice: schema → prisma/helper → service (with audit) → API (`requirePermission('content',…)`) → hook → UI. Three new tables (`pages`, `page_versions`, `page_acceptances`). The re-acceptance gate is a server-side `getCurrentUser()` check in both customer layouts that redirects owing customers to `/accept` (no middleware exists).

**Tech Stack:** Next.js 16 (App Router, Turbopack), Prisma 7.10.1 (client at `./prisma/generated`), Neon Postgres, Better Auth, Zod 4, TanStack Query, Vitest, Playwright, pnpm.

**Spec:** `docs/superpowers/specs/2026-12-22-app-content-static-pages-design.md`

## Global Constraints

- Prisma **7.10.1**; client generated to `./prisma/generated`; timestamped SQL migrations. Use the project's Prisma (`pnpm exec prisma` / `node_modules/.bin/prisma`), **never bare `npx prisma`**.
- **Migrations are applied manually and only with explicit user approval.** Generate with `--create-only`; apply to the TEST DB only (`node scripts/with-test-db.mjs …`). Nothing touches production in this plan.
- **Stage only.** Each task ends with `git add` of its files; **no `git commit` / `git push` without separate user approval**. (If the user chooses inline execution and approves commits, the stage step becomes a commit.)
- Tests run on the **test DB / port 3101** only (`node scripts/with-test-db.mjs …`), never 3100 (production).
- RBAC at the API layer via `requirePermission('content', action)`; the admin page gates with `can(actor,'content',…)` + `requireInternal()`. Service layer is thin. `content` module is already seeded and granted to Admin.
- Zod 4 for all validation. uuid7 ids; `@@map` snake_case table names.
- Wording: **"login"/"log in", never "sign in"** — in code, UI copy, tests, comments.
- Pages are **shop-wide** (no branchId); audit rows use `branchId: null`.
- Reuse shared helpers (FormDialog/PageHeader/Field/Toggle/createCrudHooks) where they fit; follow Banners for every pattern.

## Review Focus

1. **Gate bypass by deep-link** — an owing customer navigating straight to `/cart`, `/checkout`, or `/account/*` (under `(shop)`) must still be redirected, not only from `(browse)`. → test in Task 9 (hit a `(shop)` route directly).
2. **Redirect loop** — `/accept` and `/pages/*` must never be gated; an owing customer must be able to load them. → test in Task 9 (`/accept` reachable while owing).
3. **Markdown injection** — a page body containing `<script>`, raw HTML, or a `javascript:` link must render escaped/neutralized, never execute. → test in Task 7 (renderer unit).
4. **Silent edit must not re-gate** — `updatePage` (Save) must not change `currentVersion`; customers who accepted the current version keep passing the gate after an edit. → test in Task 5 (`pagesOwedByUser` empty after a Save; non-empty only after `publishPageVersion`).
5. **Idempotent acceptance** — accepting twice, or a double-submit, must not error or duplicate rows. → test in Task 5 (`recordAcceptance` idempotent via `@@unique`).

---

### Task 1: Schema + migration (3 tables)

**Files:**
- Modify: `prisma/schema.prisma` (add `Page`, `PageVersion`, `PageAcceptance` models; back-relations on `User` and — none on Branch, pages are shop-wide)
- Create: `prisma/migrations/<timestamp>_app_content_static_pages/migration.sql` (generated)

**Interfaces:**
- Produces: models `Page { id, slug @unique, title, body @db.Text, requiresAcceptance Boolean @default(false), currentVersion Int @default(1), updatedById String?, createdAt, updatedAt }`; `PageVersion { id, pageId, version Int, title, body @db.Text, publishedById String?, publishedAt, @@unique([pageId, version]) }`; `PageAcceptance { id, userId, pageId, version Int, pageVersionId String?, acceptedAt, @@unique([userId, pageId, version]), @@index([userId, pageId]) }`. onDelete: `Page.updatedBy`/`PageVersion.publishedBy`/`PageAcceptance.pageVersion` → SetNull; `PageVersion.page` → Cascade; `PageAcceptance.user` → Cascade; `PageAcceptance.page` → Restrict.

- [ ] **Step 1:** Add the three models + User back-relations to `prisma/schema.prisma`, following the Banner model's style (uuid7 default, `@@map` to `pages` / `page_versions` / `page_acceptances`).
- [ ] **Step 2:** Generate the migration without applying: `node scripts/with-test-db.mjs node_modules/.bin/prisma migrate dev --name app_content_static_pages --create-only`
  Expected: a new `migration.sql` is written; DB unchanged.
- [ ] **Step 3:** Read `migration.sql`; confirm 3 `CREATE TABLE`, the unique indexes, and FKs with the onDelete actions above (no `DROP`).
- [ ] **Step 4:** `node_modules/.bin/prisma generate` then `npx tsc --noEmit`
  Expected: client types for the 3 models exist; EXIT 0.
- [ ] **Step 5:** Stage: `git add prisma/schema.prisma prisma/migrations`

### Task 2: Apply migration + seed + grandfather backfill

**Files:**
- Modify: `prisma/seed-data.ts` (add `PAGES` array), `prisma/seed.ts` (upsert pages + v1 snapshots + backfill)
- Test: `tests/db/pages.db.test.ts` (seed assertions)

**Interfaces:**
- Consumes: Task 1 models.
- Produces: 5 seeded pages by slug (`terms, privacy, faq, about, contact`), `requiresAcceptance` true for terms+privacy; a `PageVersion` v1 for terms+privacy; a baseline `PageAcceptance` at v1 for every existing `customer` user × required page.

- [ ] **Step 1: PAUSE — ask the user to approve applying the migration to the TEST DB.** On approval: `node scripts/with-test-db.mjs node_modules/.bin/prisma migrate deploy` (applies only — never `migrate reset`).
  Expected: `app_content_static_pages` applied; "database is now in sync".
- [ ] **Step 2: Write the failing test** `tests/db/pages.db.test.ts`:
  - `seed creates 5 pages with terms+privacy requiring acceptance` → after running the pages seed block, `prisma.page.count()` is 5; `findPageBySlug('terms').requiresAcceptance` is true; `findPageBySlug('faq').requiresAcceptance` is false.
  - `seed creates a v1 snapshot for required pages` → `prisma.pageVersion.findFirst({ where: { page: { slug: 'terms' }, version: 1 } })` is non-null.
  - `backfill gives existing customers a v1 acceptance for required pages` → create a customer before seeding; after the backfill, `pagesOwedByUser(customerId)` is empty.
- [ ] **Step 3:** Run: `node scripts/with-test-db.mjs npx vitest run -c vitest.db.config.ts tests/db/pages.db.test.ts` — Expected: FAIL (seed block not written).
- [ ] **Step 4:** Add `PAGES` to `seed-data.ts` and the upsert + v1-snapshot + backfill logic to `seed.ts` (idempotent: upsert by slug; `pageVersion` upsert by `(pageId,version)`; backfill via `createMany({ skipDuplicates: true })` over existing customers). Seeded bodies are short placeholder Markdown.
- [ ] **Step 5:** Run the test — Expected: PASS. Then full seed once: `node scripts/with-test-db.mjs node_modules/.bin/prisma db seed` — Expected: completes, page counts present.
- [ ] **Step 6:** Stage: `git add prisma/seed-data.ts prisma/seed.ts tests/db/pages.db.test.ts`

### Task 3: Zod schemas

**Files:**
- Create: `schema/pages.ts`
- Modify: `schema/auth.ts:43` (`registerSchema`)
- Test: `tests/unit/pages.test.ts`

**Interfaces:**
- Produces: `PAGE_SLUGS` (readonly tuple), `pageSlugSchema = z.enum(PAGE_SLUGS)`, `pageUpdateSchema = z.object({ title: z.string().trim().min(1).max(160), body: z.string().min(1).max(20000), requiresAcceptance: z.boolean().optional() })`, `type PageUpdateInput`. `registerSchema` gains `acceptedTerms: z.literal(true)`.

- [ ] **Step 1: Write the failing test** `tests/unit/pages.test.ts`:
  - `pageUpdateSchema rejects an empty title` and `accepts a valid update`.
  - `pageSlugSchema rejects an unknown slug` (`'pricing'`) and accepts `'terms'`.
  - `registerSchema requires acceptedTerms === true` → parsing a valid body with `acceptedTerms: false` fails; with `true` succeeds. (Reuse a valid register fixture.)
- [ ] **Step 2:** Run: `npx vitest run tests/unit/pages.test.ts` — Expected: FAIL (module missing).
- [ ] **Step 3:** Create `schema/pages.ts` with the interfaces above; add `acceptedTerms: z.literal(true, { message: 'You must accept the Terms and Privacy Policy' })` **inside** `registerSchema`'s inner `z.object({...})` (before `.refine`).
- [ ] **Step 4:** Run the test — Expected: PASS. Then `npx tsc --noEmit` — EXIT 0.
- [ ] **Step 5:** Stage: `git add schema/pages.ts schema/auth.ts tests/unit/pages.test.ts`

### Task 4: Prisma helpers + audit + service

**Files:**
- Create: `prisma/helper/page.ts`, `services/pages.ts`
- Test: extend `tests/db/pages.db.test.ts`

**Interfaces:**
- Consumes: Task 1 models, Task 3 schemas.
- Produces (helper): `listPageRows()`, `findPageBySlug(slug)`, `findPublicPage(slug): { title; body } | null`, `updatePageRow(id, data)`, `publishPageVersionRow(pageId): Promise<number>` (`$transaction`: snapshot current title/body as `PageVersion` version `currentVersion+1`, set `page.currentVersion` to it, return new version), `writePageAudit(data)` (mirrors `writeBannerAudit`, `entity: 'page'`, `branchId: null`). `PageRow` type exported.
- Produces (service): `listPages()`, `getPage(slug)` (throws `notFound('Page')` if missing), `updatePage(actor, slug, input)` (validates with `pageUpdateSchema`, updates working copy, audits `'update'`; **does not touch currentVersion**), `publishPageVersion(actor, slug)` (calls `publishPageVersionRow`, audits `'publish_version'`, returns `{ version }`), `getPublicPage(slug)`.

- [ ] **Step 1: Write the failing test** (append to `tests/db/pages.db.test.ts`):
  - `updatePage changes body but not currentVersion` → after `updatePage(admin,'terms',{title,body})`, `findPageBySlug('terms').currentVersion` is unchanged and body updated; one audit row `entity='page' action='update'`.
  - `publishPageVersion bumps the version and snapshots the current body` → after `publishPageVersion(admin,'terms')`, `currentVersion` is +1 and a `PageVersion` at the new version with the current body exists; audit `action='publish_version'`.
- [ ] **Step 2:** Run the db test file — Expected: FAIL (helpers/service missing).
- [ ] **Step 3:** Implement `prisma/helper/page.ts` then `services/pages.ts` per the Interfaces. Audit `detail`/`oldValues`/`newValues` follow the banners snapshot style.
- [ ] **Step 4:** Run the db test file — Expected: PASS. `npx tsc --noEmit` — EXIT 0.
- [ ] **Step 5:** Stage: `git add prisma/helper/page.ts services/pages.ts tests/db/pages.db.test.ts`

### Task 5: Acceptance logic (the gate's core)

**Files:**
- Create: `lib/pages/acceptance.ts`
- Test: extend `tests/db/pages.db.test.ts`

**Interfaces:**
- Consumes: Task 1 models, Task 4 helpers.
- Produces: `pagesOwedByUser(userId): Promise<{ id; slug; title; body; currentVersion }[]>` (required pages where the user's max accepted version `< currentVersion`, or no acceptance). `recordAcceptance(userId, pageIds: string[]): Promise<void>` (for each page: resolve `currentVersion` + its `PageVersion` id, insert a `PageAcceptance` via `createMany({ skipDuplicates: true })`).

- [ ] **Step 1: Write the failing test** (append):
  - `a customer owes a required page after a version bump and nothing after accepting` → fresh customer, accept v1 → owed empty; `publishPageVersion('terms')` → owed contains terms; `recordAcceptance(user,[termsId])` → owed empty.
  - `editing a page (Save) does not make an accepted customer owe it` (Review Focus #4) → after `updatePage` with no publish, owed stays empty.
  - `recordAcceptance is idempotent` (Review Focus #5) → calling it twice for the same page/version leaves exactly one row for that `(user,page,version)`.
  - `a non-required page is never owed` → faq never appears in owed.
- [ ] **Step 2:** Run the db test file — Expected: FAIL.
- [ ] **Step 3:** Implement `lib/pages/acceptance.ts`.
- [ ] **Step 4:** Run the db test file — Expected: PASS. `npx tsc --noEmit` — EXIT 0.
- [ ] **Step 5:** Stage: `git add lib/pages/acceptance.ts tests/db/pages.db.test.ts`

### Task 6: Admin API routes

**Files:**
- Create: `app/api/admin/pages/route.ts`, `app/api/admin/pages/[slug]/route.ts`, `app/api/admin/pages/[slug]/publish/route.ts`
- Test: covered by the Task 9 e2e via `signedInAdminApi` plus a direct check here

**Interfaces:**
- Consumes: Task 4 service, Task 3 `pageSlugSchema`/`pageUpdateSchema`.
- Produces: `GET /api/admin/pages` → `listPages` (`content:read`); `PATCH /api/admin/pages/[slug]` → `updatePage` (`content:update`); `POST /api/admin/pages/[slug]/publish` → `publishPageVersion` (`content:update`). All wrapped with `withApi`; `slug` validated with `pageSlugSchema` (unknown → 404 via `notFound`). Mirror `app/api/admin/banners/*`.

- [ ] **Step 1: Write the failing test** `tests/e2e/pages.spec.ts` (first case): `signedInAdminApi` GET `/api/admin/pages` returns 200 with 5 pages; PATCH `/api/admin/pages/terms` with a new title returns 200; PATCH `/api/admin/pages/pricing` returns 404.
- [ ] **Step 2:** Start the test server if needed (`node scripts/with-test-db.mjs npx next dev -p 3101`), then run: `node scripts/with-test-db.mjs npx playwright test tests/e2e/pages.spec.ts -g "API"` — Expected: FAIL (routes missing).
- [ ] **Step 3:** Implement the three routes mirroring the banners routes.
- [ ] **Step 4:** Run the same e2e grep — Expected: PASS. `npx tsc --noEmit` — EXIT 0.
- [ ] **Step 5:** Stage: `git add app/api/admin/pages tests/e2e/pages.spec.ts`

### Task 7: Markdown renderer + hooks + admin PagesManager

**Files:**
- Create: `lib/markdown.ts`, `hooks/use-pages.ts`, `app/internal/admin/content/_components/pages-manager.tsx`
- Modify: `constants/query-keys.ts` (add `pages: ['admin','pages']`), `app/internal/admin/content/_components/content-tabs.tsx` (swap `PagesTab` demo for `<PagesManager pages={…} canEdit={…} />`), `app/internal/admin/content/page.tsx` (fetch `listPages()` and pass down)
- Test: `tests/unit/markdown.test.ts`; admin UI covered by Task 9 e2e

**Interfaces:**
- Consumes: Task 4 service (`listPages`), Task 6 API, Task 3 schema.
- Produces: `renderMarkdown(src: string): string` (returns safe HTML: supports `#`/`##`/`###`, `**bold**`, `*italic*`, `-` lists, `[text](href)` where href must start with `/` or `https?://` else dropped; **everything else HTML-escaped**, no raw HTML passthrough). Hooks `usePages(initialData?)`, `useSavePage()`, `usePublishPage()`. `PagesManager` renders the 5 pages, an edit dialog (title + body textarea + live `renderMarkdown` preview + `requiresAcceptance` toggle + **Save**), and a **Publish new version (require re-acceptance)** button behind a confirm.

- [ ] **Step 1: Write the failing test** `tests/unit/markdown.test.ts`:
  - `escapes raw HTML / script` (Review Focus #3) → `renderMarkdown('<script>alert(1)</script>')` contains no `<script>` (escaped to `&lt;script&gt;`).
  - `drops javascript: links` → `renderMarkdown('[x](javascript:alert(1))')` produces no `href="javascript:`.
  - `renders a heading and a bold run` → `# Hi` → `<h1>Hi</h1>`; `**b**` → `<strong>b</strong>`.
- [ ] **Step 2:** Run: `npx vitest run tests/unit/markdown.test.ts` — Expected: FAIL.
- [ ] **Step 3:** Implement `lib/markdown.ts`; then `hooks/use-pages.ts` (mirror `use-banners.ts`, import types only), `constants/query-keys.ts`, `PagesManager`, and wire `content-tabs.tsx` + server `page.tsx`.
- [ ] **Step 4:** Run the markdown test — Expected: PASS. `npx tsc --noEmit` — EXIT 0. Run full unit suite `npx vitest run` — Expected: all pass.
- [ ] **Step 5:** Stage: `git add lib/markdown.ts hooks/use-pages.ts constants/query-keys.ts app/internal/admin/content tests/unit/markdown.test.ts`

### Task 8: Customer page routes + footer links

**Files:**
- Create: `app/(public-pages)/layout.tsx` (minimal, un-gated), `app/(public-pages)/pages/[slug]/page.tsx`
- Modify: `app/(browse)/layout.tsx` (footer links to `/pages/terms`, `/pages/privacy`)
- Test: extend `tests/e2e/pages.spec.ts`

**Interfaces:**
- Consumes: Task 4 `getPublicPage`, Task 7 `renderMarkdown`.
- Produces: public route rendering `Page.body` as sanitized Markdown; unknown slug → `notFound()`.

- [ ] **Step 1: Write the failing test** (e2e): after PATCHing `terms` to a known title via `signedInAdminApi`, a guest `newUiContext` visiting `/pages/terms` sees that title; `/pages/pricing` is a 404.
- [ ] **Step 2:** Run that e2e case — Expected: FAIL.
- [ ] **Step 3:** Implement the `(public-pages)` group, the `[slug]` page, and footer links.
- [ ] **Step 4:** Run the e2e case — Expected: PASS. `npx tsc --noEmit` — EXIT 0.
- [ ] **Step 5:** Stage: `git add "app/(public-pages)" "app/(browse)/layout.tsx" tests/e2e/pages.spec.ts`

### Task 9: Re-acceptance gate + accept screen

**Files:**
- Create: `app/(public-pages)/accept/page.tsx` (accept screen + server action), `app/(browse)/_lib/require-acceptance.ts` (shared gate helper)
- Modify: `app/(browse)/layout.tsx`, `app/(shop)/layout.tsx` (call the gate)
- Test: extend `tests/e2e/pages.spec.ts`

**Interfaces:**
- Consumes: Task 5 `pagesOwedByUser`/`recordAcceptance`, `getCurrentUser` (`lib/auth/session`).
- Produces: `requireAcceptanceGate()` — `const u = await getCurrentUser(); if (u?.userType === 'customer' && (await pagesOwedByUser(u.id)).length) redirect('/accept')`. Accept screen lists owed pages + one "I agree" that runs a server action calling `recordAcceptance(u.id, owedIds)` then `redirect('/')`.

- [ ] **Step 1: Write the failing test** (e2e), logging in a customer via `loginStaffUi`-style customer login helper (or the customer login route):
  - `publishing a new Terms version blocks the customer until they accept` → publish via admin API → customer visits `/` → redirected to `/accept` → clicks I agree → lands on `/` (not `/accept`).
  - `an owing customer is also blocked on a (shop) deep-link` (Review Focus #1) → while owing, visiting `/cart` redirects to `/accept`.
  - `/accept and /pages are reachable while owing` (Review Focus #2) → while owing, `/accept` renders (no loop) and `/pages/terms` loads.
  - `a non-required page edit does not gate` → `updatePage('faq')` + publish faq is irrelevant; an accepted customer reaches `/` without redirect.
- [ ] **Step 2:** Run the e2e cases — Expected: FAIL.
- [ ] **Step 3:** Implement the gate helper, call it from both layouts, build the accept screen + server action.
- [ ] **Step 4:** Run the e2e cases — Expected: PASS. `npx tsc --noEmit` — EXIT 0.
- [ ] **Step 5:** Stage: `git add "app/(public-pages)/accept" "app/(browse)" "app/(shop)/layout.tsx" tests/e2e/pages.spec.ts`

### Task 10: Registration acceptance

**Files:**
- Modify: `app/(auth)/sign-up/page.tsx` (required Terms+Privacy checkbox), `app/api/register/route.ts` (record acceptance)
- Test: extend `tests/e2e/pages.spec.ts` (or a focused db test)

**Interfaces:**
- Consumes: Task 3 `registerSchema.acceptedTerms`, Task 5 `recordAcceptance`, `createUserWithPassword` (returns `{ userId }`).
- Produces: sign-up blocks submit until the box is checked; a successful registration writes a `PageAcceptance` at current versions for terms + privacy.

- [ ] **Step 1: Write the failing test**:
  - (unit, extend `tests/unit/pages.test.ts` if not already) registration payload without `acceptedTerms` is rejected.
  - (db/e2e) after registering a new customer, `pagesOwedByUser(newUserId)` is empty (acceptance recorded).
- [ ] **Step 2:** Run — Expected: FAIL.
- [ ] **Step 3:** Add the checkbox + link to the sign-up form; capture `{ userId }` in the register route and call `recordAcceptance(userId, [termsId, privacyId])` after user creation.
- [ ] **Step 4:** Run — Expected: PASS. Full suites: `npx vitest run`; `node scripts/with-test-db.mjs npx vitest run -c vitest.db.config.ts tests/db/pages.db.test.ts`; `node scripts/with-test-db.mjs npx playwright test tests/e2e/pages.spec.ts`; `npx tsc --noEmit` — all green.
- [ ] **Step 5:** Stage: `git add "app/(auth)/sign-up/page.tsx" app/api/register/route.ts tests`

---

## Notes for the executor

- **Approval gates:** Task 2 Step 1 (apply migration to test DB) pauses for the user. No production commands. Commits/pushes are the user's call — stage and stop unless told otherwise.
- **Server for e2e:** the 3101 test-DB server must be running (`node scripts/with-test-db.mjs npx next dev -p 3101`) and `pnpm e2e:setup` done once (branches + shop admin). Never target 3100.
- **Customer login in e2e:** check `tests/e2e/_helpers` for an existing customer-login helper; if only `loginStaffUi` exists, add a small customer-login helper (customers log in with username+password at the customer login route).
