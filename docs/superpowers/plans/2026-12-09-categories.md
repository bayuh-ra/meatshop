# Categories Master List Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admins can list, add, edit, reorder and delete categories and one level of subcategories in the database, with auto codes, gap-free sort numbers, a cover photo in Neon Object Storage, and created/modified tracking.

**Architecture:** Same layers as Suppliers: Zod schema (`schema/`) → API route (`withApi` + `requirePermission`) → service (`services/`, rules, transactions, who did it) → Prisma helper (`prisma/helper/`, queries only) → TanStack hooks (`createCrudHooks` + extra mutations) → screen. The code comes from a Postgres sequence via a column default. Sort numbers are kept gap-free per sibling group inside transactions that take an advisory lock on the group. Photos upload through our API to a public `catalog-images` bucket via `files-sdk`.

**Tech Stack:** Next.js 16 App Router, Prisma 7 + Neon Postgres, Neon Object Storage (`files-sdk` neon adapter), Zod 4, react-hook-form, TanStack Query/Table, Vitest, pnpm.

**Spec:** `docs/superpowers/specs/2026-12-09-categories-design.md`

## Global Constraints

- Fields: Name (required, 1–60), Code (auto), Sort (auto), Colour (top-level only), Description (optional, ≤ 500), Cover photo (optional, every category), Show in customer app (`is_active`, default on), Cold chain required (default off), created/modified date and by.
- No "Sold by" and no emoji icon on categories.
- Code: plain `0001`, `0002`, … `10000` (`lpad(n, greatest(4, length(n)), '0')`), sequence `category_code_seq`, function `next_category_code()`; unique, never edited, never reused; subcategories share the series.
- Sort: 1..n with no gaps **per group** (top-level = one group; each parent's children = one group). New → last + 1; delete → later ones move up 1; up/down swaps with the neighbour; parent change → end of new group, old group closes the gap.
- One level of subcategories only. A category with children can't become a child; a parent must be top-level.
- Colours (keys): `red, copper, gold, plum, teal, blue, grey`. Required for top-level, must be absent (null) for subcategories; subcategories show their parent's colour.
- Slug: built once at creation from the category's own name (`Belly` → `belly`), `-2`, `-3` on clash; never changes.
- Duplicate sibling names (case-insensitive, same parent or both top-level) → 409 `DUPLICATE` "A category named {name} already exists here", field `name`.
- Delete: blocked (409 `IN_USE`) while it has subcategories, `product_categories` rows, or `special_discount_program_categories` rows. Deleting also deletes its photo; a storage failure is logged, the row is still deleted.
- Photos: bucket `catalog-images` (`public_read`); JPEG / PNG / WebP; max 4 MB; key `categories/<uuid>.<ext>`; new key every upload; URL `${AWS_ENDPOINT_URL_S3}/catalog-images/<key>` built only in `lib/storage.ts`; old photo deleted after a successful save. Credentials never reach the browser.
- Permission module `categories` (already seeded). No new grants. Route stays `/internal/catalog/categories`.
- No hex colours in components: add `--category-<key>` CSS variables (light + dark) in `app/globals.css`.
- Shared helpers first (`createCrudHooks`, `useFormDialog`, `FormDialog`, `PageHeader`, `applyApiError`, `withApi`).
- Neon project `cool-leaf-45185891` has **one branch, `production`**, used by the app. The migration and `neon deploy` are prepared by the tasks but **run only after Bea's OK** (state target, impact, rollback; ask whether to create a `dev` branch first).
- **No commits or pushes** without Bea's separate approval. Tasks end "stage only". `next-env.d.ts` is never staged.
- Checks: `pnpm exec vitest run`, `pnpm exec tsc --noEmit`, `pnpm lint` (the `contexts/store.tsx:137` error is pre-existing).

## Review Focus

- **Two admins reorder the same group at once:** numbers must stay 1..n with no duplicates. Every sort-changing service call takes `pg_advisory_xact_lock(hashtext('categories:' || coalesce(parentId, 'root')))` first. Task 4 test `sort writes lock the group first`.
- **Moving a subcategory to another parent:** the old group closes its gap and the moved one lands last in the new group. Task 4 test `parent change appends and closes the old gap`.
- **Edit that only changes the name to the same name in different case** (`belly` → `Belly`) must not be blocked by the duplicate check against itself. Task 4 test `rename to own name in new case is allowed`.
- **Turning a top-level category into a subcategory:** its colour must be cleared (sub has no colour), and it is refused if it has children. Task 3 schema test + Task 4 test.
- **Upload of a renamed file** (`photo.jpg` that is really a PDF): rejected by checking the file's type header bytes, not only the name. Task 5 test `rejects a PDF named .jpg`.

---

### Task 1: Database migration and types

**Files:**
- Modify: `prisma/schema.prisma` (model `Category`, model `User` back-relations, enum `CategoryColor`)
- Create: `prisma/migrations/20261209120000_categories_master/migration.sql`
- Create: `types/category.ts`

**Interfaces:**
- Produces: Prisma `Category` new fields `code`, `description`, `color`, `coldChainRequired`, `createdById`, `updatedById`, relations `createdBy` / `updatedBy` (names `"Category_createdBy"`, `"Category_updatedBy"`, `onDelete: SetNull`); `isActive @default(true)`.
- Produces `types/category.ts`:
  ```ts
  export const CATEGORY_COLORS = ['red', 'copper', 'gold', 'plum', 'teal', 'blue', 'grey'] as const;
  export type CategoryColor = (typeof CATEGORY_COLORS)[number];
  export type CategoryRow = {
    id: string; code: string; name: string; slug: string; parentId: string | null; parentName: string | null;
    sortOrder: number; color: CategoryColor | null; description: string | null;
    imageKey: string | null; photoUrl: string | null; showInApp: boolean; coldChainRequired: boolean;
    childCount: number; createdAt: string; updatedAt: string; createdByName: string | null; updatedByName: string | null;
  };
  ```

- [ ] **Step 1: Change the Prisma model.** `code String @unique @default(dbgenerated("next_category_code()"))`, `description String?`, `color CategoryColor?`, `coldChainRequired Boolean @default(false) @map("cold_chain_required")`, `isActive Boolean @default(true) @map("is_active")`, `createdById`/`updatedById String? @db.Uuid` mapped to `created_by_id`/`updated_by_id`, the two User relations, and back-relations `categoriesCreated` / `categoriesUpdated` on `User`. Enum `CategoryColor { red copper gold plum teal blue grey @@map("category_color") }`.

- [ ] **Step 2: Write the migration SQL.** Generate with `pnpm exec prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script`, save as the file above, and put these **first**:
  ```sql
  DO $$ BEGIN IF (SELECT count(*) FROM "categories") > 0 THEN RAISE EXCEPTION 'categories is not empty; stop and ask'; END IF; END $$;
  CREATE SEQUENCE IF NOT EXISTS "category_code_seq";
  CREATE OR REPLACE FUNCTION next_category_code() RETURNS text LANGUAGE plpgsql AS $$
  DECLARE n bigint := nextval('category_code_seq');
  BEGIN RETURN lpad(n::text, greatest(4, length(n::text)), '0'); END $$;
  ```
  Read it: no DROP statements; FKs `ON DELETE SET NULL`; top comment with rollback (drop new columns + FKs, enum, function, sequence; `is_active` default back to none).

- [ ] **Step 3: Create `types/category.ts`** (as in Interfaces). Run `pnpm exec tsc --noEmit` — Expected: no errors.

- [ ] **Step 4: Stop and ask Bea to approve running it.** Message: target = Neon `cool-leaf-45185891`, branch `production` (`neondb`), the database the app uses; impact = adds columns to the empty `categories` table, one enum, one sequence, one function, nothing deleted; rollback = the comment in the file; ask whether to create a `dev` branch first. Wait for yes.

- [ ] **Step 5: Apply.** `pnpm exec prisma migrate deploy`, then `pnpm exec prisma generate`; drift check `pnpm exec prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` exits 0. Restart the preview dev server (stale Prisma client otherwise). Check padding once read-only: `SELECT lpad('12345', greatest(4, length('12345')), '0')` → `12345`.

- [ ] **Step 6: Stage only.**

---

### Task 2: Photo storage

**Files:**
- Modify: `neon.ts` (add bucket)
- Modify: `package.json`, `pnpm-lock.yaml` (`pnpm add files-sdk @aws-sdk/client-s3 @aws-sdk/s3-presigned-post @aws-sdk/s3-request-presigner`)
- Create: `lib/storage.ts`
- Test: `tests/unit/storage.test.ts`

**Interfaces:**
- Produces from `lib/storage.ts`:
  - `PHOTO_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const`, `MAX_PHOTO_BYTES = 4 * 1024 * 1024`
  - `detectImageType(bytes: Uint8Array): keyof typeof PHOTO_TYPES | null` (magic bytes: JPEG `FF D8 FF`, PNG `89 50 4E 47`, WebP `RIFF....WEBP`)
  - `uploadCatalogPhoto(folder: 'categories' | 'products', bytes: Uint8Array, type: keyof typeof PHOTO_TYPES): Promise<string>` → key
  - `deleteCatalogPhoto(key: string): Promise<void>`
  - `catalogPhotoUrl(key: string | null): string | null`
- `files-sdk` instance: `new Files({ adapter: neon({ bucket: 'catalog-images' }) })`, created lazily inside the module (so tests and builds without `AWS_*` don't crash on import).

- [ ] **Step 1: Write the failing tests** (mock `files-sdk` and `files-sdk/neon`):
  - `detects jpeg, png and webp from bytes`; `returns null for a PDF header (%PDF)`.
  - `upload key looks like categories/<uuid>.jpg` — matches `/^categories\/[0-9a-f-]{36}\.jpg$/`, and `files.upload` was called with that key and `{ contentType: 'image/jpeg' }`.
  - `two uploads get different keys`.
  - `catalogPhotoUrl builds the public path` — with `AWS_ENDPOINT_URL_S3='https://s3.example'` → `https://s3.example/catalog-images/categories/a.jpg`; `null` → `null`.
- [ ] **Step 2: Run** `pnpm exec vitest run tests/unit/storage.test.ts` — Expected: FAIL.
- [ ] **Step 3: Install packages and implement `lib/storage.ts`.**
- [ ] **Step 4: Run the test** — Expected: PASS.
- [ ] **Step 5: Add the bucket** to `neon.ts`: `"catalog-images": { access: "public_read" }` (keep `uploads` as is).
- [ ] **Step 6: Stop and ask Bea to approve `neon deploy`.** Impact: creates the public bucket on branch `production`; re-pulls `AWS_*` (and `DATABASE_URL`) into `.env.local`. Back up `.env.local` to the scratchpad first. Rollback: remove the line and delete the bucket in the Neon console.
- [ ] **Step 7: Deploy and smoke-check.** `neon deploy`; confirm `DATABASE_URL` user/host/db unchanged versus the backup (compare without printing secrets). Temporary script (deleted after): upload a 1×1 PNG with `uploadCatalogPhoto`, `fetch(catalogPhotoUrl(key))` with **no** credentials → 200 and `content-type: image/png`; then `deleteCatalogPhoto(key)`. If the URL fails, fix only `catalogPhotoUrl`.
- [ ] **Step 8: Stage only.**

---

### Task 3: Zod schema and shared text helpers

**Files:**
- Create: `schema/text.ts` (move `optionalText`, `clearable` here)
- Modify: `schema/branch.ts`, `schema/supplier.ts` (import them instead of local copies)
- Create: `schema/category.ts`
- Test: `tests/unit/category-schema.test.ts`

**Interfaces:**
- Produces from `schema/text.ts`: `optionalText(max: number)`, `clearable(max: number, inner?: z.ZodString)` (same behaviour as today).
- Produces from `schema/category.ts`: `categoryColorSchema` (`z.enum(CATEGORY_COLORS)`), `categorySchema` (create), `updateCategorySchema` (partial + "Nothing to update" refine), `moveCategorySchema` (`{ direction: z.enum(['up','down']) }`), types `CategoryInput`, `UpdateCategoryInput`.
- Field keys: `name, parentId, color, description, imageKey, showInApp, coldChainRequired`. No `code`, `slug`, `sortOrder`. `showInApp` is written to the `isActive` column by the service.
- `imageKey` must match `/^categories\/[0-9a-f-]{36}\.(jpg|png|webp)$/` (only keys our upload route makes); `null` in update removes the photo. Test: `rejects an imageKey outside categories/`.
- Rule (both schemas, via `superRefine` on the final object): `parentId` empty/null → `color` required ("Pick a colour"); `parentId` set → `color` must be null/absent ("Subcategories use their parent's colour"). For update, apply the rule only when `parentId` or `color` is in the body; the service re-checks against the stored row.

- [ ] **Step 1: Write the failing tests**
  ```ts
  it('requires a name', () => expect(categorySchema.safeParse({ name: '  ', color: 'red' }).success).toBe(false));
  it('rejects a name over 60', () => expect(categorySchema.safeParse({ name: 'x'.repeat(61), color: 'red' }).success).toBe(false));
  it('top-level needs a colour', () => expect(categorySchema.safeParse({ name: 'Pork' }).success).toBe(false));
  it('subcategory may not have a colour', () => expect(categorySchema.safeParse({ name: 'Belly', parentId: UUID, color: 'red' }).success).toBe(false));
  it('subcategory without colour is fine', () => expect(categorySchema.safeParse({ name: 'Belly', parentId: UUID }).success).toBe(true));
  it('defaults showInApp true and coldChainRequired false', () => { const v = categorySchema.parse({ name: 'Pork', color: 'red' }); expect(v.showInApp).toBe(true); expect(v.coldChainRequired).toBe(false); });
  it('rejects a description over 500', () => expect(categorySchema.safeParse({ name: 'Pork', color: 'red', description: 'x'.repeat(501) }).success).toBe(false));
  it('drops code and sortOrder sent by the client', () => { const v = categorySchema.parse({ name: 'Pork', color: 'red', code: '0009', sortOrder: 5 }); expect('code' in v || 'sortOrder' in v).toBe(false); });
  it('update turns "" description into null', () => expect(updateCategorySchema.parse({ description: '' }).description).toBeNull());
  it('update rejects an empty body', () => expect(updateCategorySchema.safeParse({}).success).toBe(false));
  it('rejects an unknown colour', () => expect(categorySchema.safeParse({ name: 'Pork', color: 'pink' }).success).toBe(false));
  ```
  Existing `tests/unit/supplier-schema.test.ts` and branch schema tests must still pass unchanged.
- [ ] **Step 2: Run** `pnpm exec vitest run tests/unit/category-schema.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** `schema/text.ts`, switch branch/supplier to it, then `schema/category.ts`.
- [ ] **Step 4: Run** `pnpm exec vitest run tests/unit/category-schema.test.ts tests/unit/supplier-schema.test.ts` and the branch schema test — Expected: PASS.
- [ ] **Step 5: Stage only.**

---

### Task 4: Prisma helper and service

**Files:**
- Create: `prisma/helper/category.ts`
- Create: `services/categories.ts`
- Test: `tests/unit/categories.test.ts`

**Interfaces:**
- Consumes: Task 1 types, Task 2 `catalogPhotoUrl`, `deleteCatalogPhoto`, Task 3 inputs, `SessionUser`, `notFound` (`services/access/shared`), `HttpError` (`lib/http`), `prisma` (`lib/db`).
- Produces (helper, each takes an optional `tx`): `findCategories()` (include `parent: { select: { name: true } }`, `_count: { select: { children: true, productCategories: true, specialDiscountProgramCategories: true } }`, `createdBy`/`updatedBy` names; order `parentId nulls first, sortOrder`), `findCategoryById(id, tx?)`, `findSiblings(parentId: string | null, tx)` (ordered by `sortOrder`), `findSiblingByName(parentId, name, tx)` (case-insensitive, `mode: 'insensitive'`), `slugExists(slug, tx)`, `insertCategory(data, tx)`, `updateCategoryRow(id, data, tx)`, `deleteCategoryRow(id, tx)`, `lockGroup(parentId: string | null, tx)` (`SELECT pg_advisory_xact_lock(hashtext($1))` with `'categories:' + (parentId ?? 'root')`).
- Produces (service):
  - `listCategories(): Promise<CategoryRow[]>` (maps `isActive` → `showInApp`, `imageKey` → `photoUrl` via `catalogPhotoUrl`, `_count.children` → `childCount`)
  - `createCategory(actor, input): Promise<{ id: string; code: string }>`
  - `updateCategory(actor, id, input): Promise<{ id: string }>`
  - `moveCategory(actor, id, direction: 'up' | 'down'): Promise<{ id: string }>`
  - `deleteCategory(id): Promise<{ id: string }>`
  - `slugify(name: string): string` (lowercase, ASCII, non-alphanumerics → `-`, trimmed dashes; empty result → `category`)

Rules the service enforces (all inside `prisma.$transaction`, `lockGroup` before reading siblings):
- create: parent (if any) must exist and be top-level (400 field `parentId` "Pick a top-level category"); duplicate sibling name → 409; slug from `slugify`, add `-2`, `-3`… while `slugExists`; `sortOrder = siblings.length + 1`; `createdById = updatedById = actor.id`.
- update: 404 if missing; final parent/colour pair checked against the stored row (sub → colour forced null; top-level without colour → 400); a category with children can't get a parent (400 "Move or delete its subcategories first"); duplicate check excludes itself; parent change → lock both groups (lower key first), append to new group, renumber old group 1..n; slug never touched; `updatedById = actor.id`; if `imageKey` changed and the old one was set → `deleteCatalogPhoto(old)` **after** the transaction commits (errors logged with `console.error`, not thrown).
- move: swap `sortOrder` with the neighbour; at the ends → 400 `CANT_MOVE`; sets `updatedById`.
- delete: 404 if missing; any of the three counts > 0 → 409 `IN_USE` with message "Move or delete its {n} subcategories first" / "{n} products use this category" / "It is used by {n} special discount programs"; delete row, renumber its group 1..n; after commit delete the photo (log errors).

- [ ] **Step 1: Write the failing tests** (mock `../../lib/db` with an in-memory `$transaction(fn) => fn(tx)` like `tests/unit/branches.test.ts`; mock `lib/storage`):
  - `slugify('Pork Belly (Liempo)')` → `'pork-belly-liempo'`; `slugify('!!!')` → `'category'`.
  - `create appends at the end` — siblings sortOrder 1,2 → insert data `sortOrder: 3`.
  - `create sets createdById and updatedById` and never sends `code`.
  - `create returns the database code` — `{ id: 'x', code: '0001' }`.
  - `slug clash gets -2` — `slugExists('belly')` true, `('belly-2')` false → slug `belly-2`.
  - `duplicate sibling name is 409` — `findSiblingByName` returns another id → HttpError 409 `DUPLICATE`.
  - `rename to own name in new case is allowed` — `findSiblingByName` returns the same id → no error.
  - `parent must be top-level` — parent row has `parentId` set → 400.
  - `category with children can't become a subcategory` → 400.
  - `parent change appends and closes the old gap` — old group A(1) B(2) C(3), move B to parent P with 2 children → B gets sortOrder 3 in P; A=1, C=2.
  - `update never changes slug` — update data has no `slug` key.
  - `delete closes the gap` — group 1,2,3, delete 2 → old 3 updated to 2.
  - `delete blocked with subcategories / products / discount links` → 409 `IN_USE` (three cases, messages as above).
  - `delete still succeeds when the photo delete fails` — `deleteCatalogPhoto` rejects → service resolves, `console.error` called.
  - `move up swaps with the previous`; `first can't move up` → 400; `last can't move down` → 400.
  - `sort writes lock the group first` — `lockGroup` called before `findSiblings` in create, move, delete, parent change.
  - `list maps rows to CategoryRow` — `isActive: false` → `showInApp: false`; `imageKey: 'categories/a.jpg'` → `photoUrl` from mocked `catalogPhotoUrl`; dates to ISO strings; names from relations.
- [ ] **Step 2: Run** `pnpm exec vitest run tests/unit/categories.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement the helper and service.**
- [ ] **Step 4: Run the test** — Expected: PASS.
- [ ] **Step 5: Stage only.**

---

### Task 5: API routes

**Files:**
- Create: `app/api/admin/categories/route.ts` (GET, POST)
- Create: `app/api/admin/categories/[id]/route.ts` (PATCH, DELETE)
- Create: `app/api/admin/categories/[id]/move/route.ts` (POST)
- Create: `app/api/admin/categories/photo/route.ts` (POST, multipart field `file`)
- Test: `tests/unit/categories-route.test.ts`

**Interfaces:**
- Consumes: Task 4 service, Task 3 schemas, Task 2 `detectImageType`, `uploadCatalogPhoto`, `catalogPhotoUrl`, `MAX_PHOTO_BYTES`; `requirePermission`, `withApi`, `idSchema` (`schema/access`).
- Produces: `GET` → `{ categories: CategoryRow[] }` (`categories:read`); `POST` → 201 `{ id, code }` (`create`); `PATCH /[id]` → `{ id }` (`update`); `DELETE /[id]` → `{ id }` (`delete`); `POST /[id]/move` body `{ direction }` → `{ id }` (`update`); `POST /photo` → 201 `{ key, url }` (`update`; the create form uploads too, so also accept `create`: check `create` first, fall back to `update`).
- Photo errors: no file → 400 `NO_FILE`; over 4 MB → 413 `TOO_LARGE` "Photo must be 4 MB or smaller"; wrong bytes → 415 `BAD_TYPE` "Use a JPEG, PNG or WebP image".

- [ ] **Step 1: Write the failing tests** (mock `lib/rbac/can`, `services/categories`, `lib/storage`, as in `tests/unit/suppliers-route.test.ts`):
  - `GET checks categories:read`; `POST checks categories:create` → 201; `POST without permission` → 403 and service not called.
  - `POST top-level without colour` → 400 with a `color` field error.
  - `PATCH with a non-UUID id` → 400; `DELETE checks categories:delete`; `DELETE blocked` — service throws 409 `IN_USE` → 409 with the message.
  - `move rejects direction "left"` → 400.
  - `photo rejects a PDF named .jpg` → 415; `photo rejects 4 MB + 1 byte` → 413; `photo accepts a small PNG` → 201 `{ key, url }`.
- [ ] **Step 2: Run** `pnpm exec vitest run tests/unit/categories-route.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement the four route files** (copy the suppliers route shape; photo route reads `await req.formData()`).
- [ ] **Step 4: Run the test** — Expected: PASS.
- [ ] **Step 5: Stage only.**

---

### Task 6: Screen, colour tokens, docs and browser check

**Files:**
- Modify: `constants/query-keys.ts` (`categories: ['admin', 'categories'] as const`)
- Create: `hooks/use-categories.ts`
- Modify: `app/globals.css` (`--category-red` … `--category-grey`, light and dark, near the demo colours)
- Replace: `app/internal/catalog/categories/page.tsx` (server page)
- Create: `app/internal/catalog/categories/_components/categories-manager.tsx`, `category-tree.tsx`, `category-form.tsx`, `photo-field.tsx`
- Modify: `README.md`, `PROJECT-ARCHITECTURE.md` (Categories = real database)

**Interfaces:**
- Consumes: Task 5 API, Task 1 `CategoryRow` / `CATEGORY_COLORS`, Task 3 `categorySchema`.
- Produces: from one `createCrudHooks<CategoryRow, z.input<typeof categorySchema>, z.input<typeof updateCategorySchema>, { id: string; code: string }>({ queryKey: queryKeys.categories, url: '/api/admin/categories', listField: 'categories' })` → `useCategories`, `useCreateCategory`, `useUpdateCategory`, `useDeleteCategory` (`useRemove`); plus `useMoveCategory()` (POST `/[id]/move`) and `useUploadCategoryPhoto()` (plain `fetch` with `FormData`, same error shape as `apiFetch`).

- [ ] **Step 1: Hooks, query key, colour tokens.**
- [ ] **Step 2: Page** — like `app/internal/suppliers/page.tsx`: `requireInternal`, redirect to `/unauthorized` without `categories:read`, load `listCategories()` and `can(...)` for create/update/delete, `<DashboardLayout title="Categories" eyebrow="Catalog & Stock" hideBranch>`. Keep the catalog section tabs (Products / Categories / Cuts & prep options) from the demo page.
- [ ] **Step 3: Tree + manager.** `PageHeader` eyebrow "{n} categories · {m} subcategories", title "Categories", description "The order here is the order on the customer app's home screen.", button "Add category". Top-level rows with an expand toggle and their subcategories indented below. Columns: Sort, Code, Photo (40 px thumbnail or placeholder), Name (+ colour dot from `--category-<key>`; subs use the parent's), Show in app (Yes/No badge), Cold chain (badge when on), Subcategories (count, top-level only). Row actions (only when allowed): Edit, Add subcategory (top-level), Move up / Move down (disabled at the ends), Delete (confirm dialog "Delete {name}? This can't be undone."). Errors from move/delete show as a toast with the server message. Empty state: "No categories yet. Add your first category." Buttons "Expand all" / "Collapse all".
- [ ] **Step 4: Form + photo field.** `FormDialog` (`className="sm:max-w-2xl"`), title "Add category" / "Add subcategory" / "Edit category". Fields: Parent (select: "None (top-level)" + top-level categories except itself; disabled when it has children), Name, Colour (7 swatches as radio buttons with names; hidden when a parent is chosen, and cleared), Description (textarea), Cover photo (pick → upload at once → preview; Replace; Remove sets `imageKey` null; shows server errors), Show in customer app (switch), Cold chain required (switch, help text "Needs an insulated bag; delivery within 60 minutes"). In Edit: "Code 0001" read-only at the top; "Created {date} by {name or —}" and "Modified {date} by {name or —}" at the bottom (`en-PH`, `Dec 9, 2026, 3:05 PM`). Server field errors via `applyApiError`. Toast after create: "Category 0001 added".
- [ ] **Step 5: Checks.** `pnpm exec tsc --noEmit`, `pnpm exec vitest run`, `pnpm lint` — Expected: no type errors, all tests pass, only the pre-existing lint error.
- [ ] **Step 6: Browser check** (preview server, `/internal/catalog/categories`):
  1. Empty state shows.
  2. Add "Pork" (Red, with a photo) → code `0001`, sort 1, thumbnail loads.
  3. Add "Chicken" (Gold) → `0002`, sort 2; Move "Chicken" up → Chicken 1, Pork 2.
  4. Add subcategory "Belly" under Pork → `0003`, sort 1 under Pork, red dot; adding a second "belly" under Pork → "A category named belly already exists here".
  5. Delete Pork → blocked ("Move or delete its 1 subcategories first"); delete Belly → gone; delete Pork → Chicken stays sort 1, Pork's photo URL now 404s.
  6. Edit Chicken: toggle Cold chain, save, reopen → "Modified … by Super Admin".
  Screenshot the tree for Bea. Leave the test data or remove it as Bea prefers.
- [ ] **Step 7: Docs** — README status and PROJECT-ARCHITECTURE migration table: Categories = real database; note the `catalog-images` bucket and the `AWS_*` variables the host will need. Stage only.
- [ ] **Step 8: Ask Bea to commit** (one commit for the feature plus the design doc, this plan, and the Neon setup already in the working tree: `neon.ts`, `.gitignore` `.neon` line, `@neon/config` / `@neon/env` in `package.json` + lockfile; `next-env.d.ts` excluded). Push only after a separate yes.
