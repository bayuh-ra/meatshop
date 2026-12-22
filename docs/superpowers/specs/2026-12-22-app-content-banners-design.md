# App Content — Banners (first slice) Design

**Date:** 2026-12-22
**Author:** Bea (LAP IT) with Claude
**Status:** For approval

## Intent & why

The Admin "App Content & Branding" page (`app/internal/admin/content/page.tsx`) is the
last demo module: it reads/writes the in-memory `contexts/store`, not the database.
Make its **Home / Banners** tab real — persisted to the DB with RBAC + audit, the same
layered shape as the Settings work — AND wire it into the real customer home
(`app/(browse)/page.tsx`) so banners actually appear to shoppers. This is the one slice
of App Content with a visible customer payoff.

## Goals

1. A `banners` table; admins create/edit/delete/reorder/activate banners, targeted at
   all branches or one branch.
2. Banners are governed by a **new `content` RBAC module** (`content:read/create/update/delete`).
3. Active banners for the shopper's current branch render on the customer home, between
   the static `<Hero>` and the category grid.
4. Every write is audited (module `content`, entity `banner`).

## Non-goals (explicitly out of this slice)

- Photo/image upload for banners (needs object storage) — v1 is **gradient + emoji + text + optional link** only.
- The other three Content tabs (Static pages, Brand, Notification templates) stay as-is.
  (Brand is already real via `ThemeSetting`; the rest are future slices.)
- "Home sections" ordering and "Featured categories" reordering from the demo Home tab.
- Any change to the `/platform` area.

## Constraints

- Never run migrations or seed against **production**. All DB work runs on the Neon
  **`test`** branch via `node scripts/with-test-db.mjs ...` (`.env.test.local`).
- **Stop for approval** before applying the migration or re-running the seed on the test DB.
- Production apply (`prisma migrate deploy` + `prisma db seed`) is a separate, user-driven,
  approval-gated step. The seed is idempotent and additive (upserts modules, auto-creates
  permissions, grants Admin via `createMany skipDuplicates`) — it never overwrites admin edits.
- No `next build` / deleting `.next` / branch switch while the port-3100 dev server runs.
- **Stage only — no commits** without separate approval.
- Copy/wording: "login" / "log in", never "sign in".

## Approaches considered

1. **Reuse the existing `theme` permission** — fastest, no prod RBAC change. Rejected by
   Bea: banners aren't theme; wanted a correct, dedicated module.
2. **New `content` module (chosen).** Add `{ key: "content", name: "App content" }` to
   `MODULES`; the idempotent seed auto-creates `content:*` permissions and grants them to
   the Admin role ("all_except_theme"). `can()` reads real grant rows (no dynamic shortcut),
   so the reseed is **required** for Admin to manage banners.
3. **Replace the static `<Hero>` with banner data** — rejected; Hero is a fixed brand
   banner. Banners are an **additional** carousel section, Hero untouched.

## Data model

```prisma
model Banner {
  id          String   @id @default(uuid(7)) @db.Uuid
  title       String                         // shown on the card; required
  subtitle    String?
  color       String                         // gradient token, e.g. "from-amber-400 to-orange-500"
  emoji       String?
  href        String?                        // optional link; must be an internal path ("/...")
  branchId    String?  @map("branch_id") @db.Uuid  // null = all branches
  active      Boolean  @default(true)
  sort        Int      @default(0)
  updatedById String?  @map("updated_by") @db.Uuid
  createdAt   DateTime @default(now()) @map("created_at") @db.Timestamptz
  updatedAt   DateTime @updatedAt @map("updated_at") @db.Timestamptz

  branch    Branch? @relation("Banner_branch", fields: [branchId], references: [id])
  updatedBy User?   @relation("Banner_updatedBy", fields: [updatedById], references: [id])

  @@index([branchId])
  @@index([updatedById])
  @@index([active, sort])
  @@map("banners")
}
```
Back-relations added on `Branch` (`Banner_branch`) and `User` (`Banner_updatedBy`).
Targeting mirrors `Setting` (branchId null = global). `onDelete` default (restrict); a
branch with banners can't be hard-deleted — acceptable (branches are soft-managed).

## RBAC & audit

- New module key `content`; actions create/read/update/delete (approve N/A).
- Admin page: server component, `requireInternal()` + `if (!can(actor,'content','read')) redirect('/unauthorized')`.
- API routes: `requirePermission('content', <action>)`.
- Audit: resolve `content` moduleId, `prisma.auditLog.create({ entity:'banner', entityId:<uuid>, ... })`.

## Customer consumer

- `services/shop.ts` → `listActiveBanners(branchId)`: active banners where `branchId` is
  null OR equals the current branch, ordered by `sort`.
- New `app/(browse)/_components/banner-carousel.tsx` renders the cards (reuse the demo's
  gradient card look).
- `app/(browse)/page.tsx`: fetch banners for `branch.id`, render the carousel between
  `<Hero/>` and the category grid when non-empty.

## Review focus (inputs the tests must pin)

1. Inactive banners, and banners for another branch, must NOT show on the customer home.
2. `href` must be an internal path ("/..."), never an external URL (open-redirect).
3. A banner whose `branchId` points at a non-existent branch is rejected (FK/validation).
4. Reorder must stay consistent (no duplicate/negative `sort`) and be audited.
5. Over-long title/subtitle are length-capped by the Zod schema.

## Left to the builder

Follow the Settings implementation as the pattern (`prisma/helper/setting.ts`,
`services/settings.ts`, `app/api/admin/settings/route.ts`, `hooks/use-settings.ts`,
`app/internal/admin/settings/_components/settings-manager.tsx`). Idiomatic choices
(component breakdown, exact Tailwind) are the builder's.
