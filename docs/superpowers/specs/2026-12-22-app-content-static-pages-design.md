# App Content → Static pages (with re-acceptance) — Design

**Date:** 2026-12-22
**Author:** Bea (LAP IT), with Claude
**Status:** Draft for approval
**Module:** App content (`content` RBAC module, shared with Banners)

## Intent & why

The admin "App Content → Static pages" tab is currently a demo (local state, no storage, no customer-facing pages). This slice makes it real so the shop can:

1. **Edit legal/info pages without a code deploy** — Terms of Service, Privacy Policy, FAQ, About, Contact — and have customers read them at real URLs.
2. **Force customers to re-accept Terms/Privacy when they materially change**, with a provable record of exactly what each customer agreed to and when.

The "why" for part 2 is legal: when the shop changes its Terms or Privacy Policy, it needs consent to the *new* text, and needs to be able to show later what a given customer accepted.

All product/UX decisions below marked **[call]** were made by Claude at the user's request ("just do what is standard"); the user delegated this area.

## Goals

- Admin can edit the title + body (Markdown) of 5 pages, with a live preview.
- Each page is viewable by anyone at a stable URL.
- Admin can mark a page as "requires acceptance" (default: Terms + Privacy).
- Admin can **publish a new version that requires re-acceptance** — a deliberate action, separate from ordinary edits.
- A logged-in customer whose accepted version is behind the current required version is **hard-blocked** until they accept.
- New customers accept the current Terms + Privacy at sign-up.
- Every acceptance stores an immutable snapshot of the exact text + version accepted.
- All admin writes are audited (reusing the banners audit pattern).

## Non-goals

- No rich-text/WYSIWYG editor (Markdown only).
- No per-branch pages (pages are shop-wide).
- No arbitrary admin-created pages — the 5 are a fixed, seeded set.
- No acceptance requirement for **staff** (customers only).
- No email notification when a new version publishes.
- No public version history UI (snapshots exist in the DB for the legal record; not surfaced as a customer-facing changelog).

## Anti-goals (would make this a failure even if it "works")

- Ordinary typo fixes nagging every customer to re-accept. Re-acceptance must be deliberate.
- A customer able to shop while owing acceptance of a current required page (gate must not be bypassable by deep-linking).
- A redirect loop (the accept screen and the pages themselves must never be gated).
- Losing the record of what a customer accepted when the admin later edits the page.

## Constraints

- Prisma 7.10.1, client generated to `./prisma/generated`; timestamped SQL migrations. **Migrations applied manually** (Vercel does not auto-migrate); test DB only until the user runs prod.
- Next.js 16 App Router, Turbopack. **No root middleware exists** — the gate is a server-side layout check.
- RBAC via `requirePermission('content', action)` at the API layer; service layer stays thin (matches banners).
- Zod 4 everywhere; layered pattern: schema → prisma/helper → service (with audit) → API route → hook → UI.
- Wording: "login"/"log in", never "sign in".
- Stage only; no commits/migrations without separate approval. Nothing runs against production.
- Reuse shared helpers (createCrudHooks/useFormDialog/FormDialog/PageHeader) where they fit.

## Approaches considered

**The gate (how a hard-block is enforced without middleware):**

- **A. Server check in the customer layout(s) + redirect to `/accept`.** `getCurrentUser()` in the customer layout; if a customer owes acceptance, `redirect('/accept')`. The accept route is outside the gated layout. **[chosen]** — standard App Router pattern, works with the existing `(browse)`/`(shop)` route groups, no new infra, server-rendered so it can't be skipped by disabling JS.
- B. Next.js middleware. Rejected: none exists today, it can't easily read the DB/session at the edge here, and it would be new infra for one check.
- C. Client-side guard (useEffect redirect). Rejected: bypassable (flash of content, disabled JS), not acceptable for a legal gate.

**Versioning / snapshot model:**

- **A. Editable `Page` (current text) + immutable `PageVersion` snapshots created on "publish new version" + `PageAcceptance` pointing at a version.** **[chosen]** — the live page is simple to edit and read; the snapshot captures exactly what was accepted; acceptance is a cheap integer comparison (accepted version ≥ current required version).
- B. Snapshot on every edit. Rejected: conflates typo fixes with material changes, and the anti-goal is precisely that re-acceptance be deliberate.
- C. No snapshot, store only a version number. Rejected: can't prove what text the customer saw/accepted — defeats the legal purpose.

## The design (decided)

### Data model (3 new tables)

**`Page`** (`@@map("pages")`)
- `id` uuid7 PK
- `slug` String @unique — one of `terms`, `privacy`, `faq`, `about`, `contact`
- `title` String
- `body` String @db.Text — current/working Markdown
- `requiresAcceptance` Boolean @default(false)
- `currentVersion` Int @default(1) — the version customers must have accepted (for required pages)
- `updatedById` String? → User (onDelete: SetNull)
- `createdAt` / `updatedAt`

**`PageVersion`** (`@@map("page_versions")`) — immutable snapshots
- `id` uuid7 PK
- `pageId` String → Page (onDelete: Cascade — snapshots belong to the page)
- `version` Int
- `title` String, `body` String @db.Text — frozen copy at publish time
- `publishedById` String? → User (onDelete: SetNull)
- `publishedAt` DateTime @default(now())
- `@@unique([pageId, version])`

**`PageAcceptance`** (`@@map("page_acceptances")`)
- `id` uuid7 PK
- `userId` String → User (onDelete: Cascade)
- `pageId` String → Page (onDelete: Restrict — keep the record even if someone tries to remove a page; pages aren't deletable anyway)
- `version` Int — the version accepted
- `pageVersionId` String? → PageVersion (onDelete: SetNull) — link to the frozen text
- `acceptedAt` DateTime @default(now())
- `@@unique([userId, pageId, version])` — history kept (idempotent re-accept of the same version)
- Index `[userId, pageId]`

"Current acceptance" for a (user, page) = the max `version` row. A customer **owes** acceptance of a required page when `max(accepted version) < page.currentVersion` (or no row).

### Seeding (prisma/seed-data.ts + seed.ts)

Idempotent upsert of the 5 pages by `slug` with placeholder bodies, `currentVersion = 1`. `requiresAcceptance = true` for `terms` + `privacy`, `false` for the rest. For each required page, upsert its `PageVersion` v1 (snapshot of the seeded body) so acceptances can point at it. **[call]** Seeded bodies are short placeholder text the admin replaces (no real legal copy invented).

### Existing customers at launch (grandfather backfill) [call]

The gate treats "no acceptance row" as "owes acceptance". On first deploy, `PageAcceptance` is empty, so **every pre-existing customer would be hard-blocked** to accept v1 on their next visit. That is the wrong launch UX and isn't a "deliberate material change".

**[call]** Grandfather existing customers: the migration (or seed step) backfills one baseline `PageAcceptance` at `currentVersion` (1) for every existing `customer` user, for each required page (terms, privacy). Result: launch blocks nobody; the gate only ever fires on a **future** deliberate "publish new version". New signups still accept explicitly at sign-up.

This is a product/legal call the user delegated ("do the standard"). The user may override it (e.g. "make every current customer re-accept v1 once") — if so, drop the backfill and the gate blocks the existing base once at launch.

### Admin (reuse `content` module)

- `app/internal/admin/content/_components/content-tabs.tsx` — the "Static pages" tab becomes a real `PagesManager` (Home tab already = BannersManager). `PagesManager` receives the same `canEdit` prop `ContentTabs` already threads (page-level gate is `can(actor,'content',…)` + `requireInternal()` in the server page; the API routes independently enforce `requirePermission('content',…)`).
- `PagesManager`: lists the 5 pages; editing a page opens a dialog with title + body (Markdown textarea + live preview, mirroring the banner preview), a `requiresAcceptance` toggle, **Save** (updates working text silently) and **Publish new version (require re-acceptance)** (bumps `currentVersion`, writes a new `PageVersion` snapshot). Publish shows a confirm ("every customer will be asked to accept again").
- Service `services/pages.ts` (thin; RBAC at API): `listPages`, `getPage`, `updatePage` (title/body/requiresAcceptance), `publishPageVersion` (snapshot + bump), each writing an audit row (`writePageAudit`, entity `page`, reusing the banners audit resolver for the `content` module).
- Prisma helper `prisma/helper/page.ts`: row queries + `$transaction` for publish.
- API: `app/api/admin/pages/route.ts` (GET `content:read`), `[slug]/route.ts` (PATCH `content:update`), `[slug]/publish/route.ts` (POST `content:update`). `slug` validated against the fixed enum (`terms|privacy|faq|about|contact`); unknown → 404.
- Hooks `hooks/use-pages.ts`: `usePages`, `useSavePage`, `usePublishPageVersion`.

### Customer reading

- Public route `app/(public-pages)/pages/[slug]/page.tsx` (its own route group, **not** under the gated customer layout, so reading a page never triggers the gate). Renders `Page.body` as Markdown. Unknown slug → 404.
- Footer link(s) in `app/(browse)/layout.tsx` to the pages (at least Terms + Privacy).
- **[call]** Markdown rendered with a small safe renderer (escape HTML; support headings, bold, lists, links). Builder check confirmed **no Markdown renderer/sanitizer exists** in the repo and no dependency for one — add a minimal server-side renderer (no new dependency, or a vetted tiny one), nothing to reuse.

### Re-acceptance gate

- Helper `lib/pages/acceptance.ts`: `pagesOwedByUser(userId)` → required pages where the user's accepted version < currentVersion. `recordAcceptance(userId, pageIds)` → writes a **separate `PageAcceptance` row per page** at each page's current version + snapshot.
- Gate lives in **both customer layouts** (confirmed by builder check — a browse-only gate is bypassable by deep-linking to `/cart`, `/checkout`, `/account/*`):
  - `app/(browse)/layout.tsx` (home, categories, products, search)
  - `app/(shop)/layout.tsx` (cart, checkout, my-orders, account) — gated now even though its contents are still demo, so the gate can't be bypassed.
  - Each calls `const user = await getCurrentUser()` (React-cached, so the two layouts share one session read); if `user?.userType === 'customer'` and `pagesOwedByUser(user.id)` is non-empty → `redirect('/accept')`. Use `getCurrentUser()`, **not** `requireCustomer()` (guests and staff must pass through un-gated).
- `app/accept/page.tsx` (outside both gated layouts): lists owed pages with their current text and **one combined "I agree" button** [call] that records a separate per-page acceptance (so each page has its own provable snapshot), then redirects back. Logged-out users never hit it.

### Registration

- `schema/auth.ts`: add `acceptedTerms: z.literal(true, { errorMap: () => ({ message: 'You must accept the Terms and Privacy Policy' }) })` **inside** `registerSchema`'s inner `z.object({...})` (before the existing `.refine(...)`, which returns a ZodEffects that can't take new keys).
- `app/(auth)/sign-up/page.tsx`: add a required checkbox linking to `/pages/terms` and `/pages/privacy`.
- `app/api/register/route.ts`: `createUserWithPassword` returns `{ userId }` (confirmed) — capture it (currently discarded) and `recordAcceptance(userId, [termsPageId, privacyPageId])` at current versions. The new account is unverified with no session yet, so acceptance is written from the returned `userId` directly.

### Audit

- Reuse the banners audit approach: `writePageAudit` resolves the `content` moduleId and writes an `AuditLog` row with `entity='page'`, `entityId=page id`, action one of `update` / `publish_version` / (registration acceptance is not an admin action, so not audited here).

### Tests (TDD, mirroring banners)

- **Schema unit** (`tests/unit/pages.test.ts`): registerSchema requires `acceptedTerms === true`; page update schema; publish schema.
- **DB tests** (`tests/db/pages.db.test.ts`, Neon test branch): update page; publish new version creates a snapshot + bumps currentVersion + audit row; `pagesOwedByUser` returns a required page after a version bump and nothing after acceptance; acceptance is idempotent per version; non-required page never owed.
- **e2e** (`tests/e2e/pages.spec.ts`, port 3101): admin edits a page and it shows at its URL; admin publishes a new Terms version → a logged-in customer is redirected to `/accept` and, after accepting, reaches the shop; a non-required page edit does not trigger the gate.
- **seed-data unit**: the 5 pages present; terms+privacy requiresAcceptance.

## Left to the builder

- Exact file layout of the `(public-pages)` group for `/pages/[slug]` and `/accept` (both confirmed collision-free).
- The minimal Markdown renderer's exact feature set (headings, bold, italics, lists, links; escape everything else).
- Shared-helper reuse (FormDialog/PageHeader/createCrudHooks) where it fits the pages manager.
- Idiomatic Prisma for "max accepted version per page" (groupBy vs per-page query) — either is fine, backed by `@@unique([userId,pageId,version])`.
- How the launch backfill runs (a data step in the migration vs an idempotent seed block) — either, as long as it's idempotent.

## Decisions settled during builder review (user delegated — may override)

1. **Grandfather existing customers** with a baseline v1 acceptance backfill, so launch blocks no one and the gate only fires on future deliberate version bumps. (Alternative: block the existing base once at launch to get fresh explicit consent.)
2. **One combined "I agree"** at the accept screen and sign-up, recording a separate per-page snapshot. (Alternative: separate per-page consent checkboxes.)
3. Gate covers both `(browse)` and `(shop)` layouts; `(shop)` gated now despite demo contents.
4. No Markdown renderer exists → add a minimal safe server-side one.
