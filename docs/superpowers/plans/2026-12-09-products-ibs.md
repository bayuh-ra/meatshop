# Products from iBS POS Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the demo Products and Import screens with real ones: staff upload an iBS item export, preview, confirm, then edit website-only fields and switch products online per branch.

**Architecture:** Pure parsing (`lib/ibs/parse-items.ts`) and pure planning (`lib/ibs/plan-import.ts`) are tested without a database. `services/product-import.ts` and `services/products.ts` apply them through `prisma/helper/product.ts`. API routes under `app/api/admin/products/*` (`withApi`, `requirePermission`), hooks in `hooks/use-products.ts`, screens in `app/internal/catalog/{products,import}/_components/`.

**Tech Stack:** Next.js 16, Prisma 7 on Neon Postgres, Zod 4, TanStack Query, react-hook-form, Vitest, Playwright, pnpm.

**Spec:** `docs/superpowers/specs/2026-12-09-products-ibs-import-design.md`

## Global Constraints
- No commits or pushes; stage only. Bea approves commits separately. Never stage `next-env.d.ts` or `test-results/`.
- Nothing is ever written to iBS. The website never connects to MySQL.
- Migration: Neon `test` branch first (via `.env.test.local`), then **production** (`ep-misty-credit-biqqi1z6`) only after Bea's explicit yes with target, impact and rollback explained. After `prisma generate`, restart the preview server.
- Permissions: `products` read/create/update/delete for import and website fields; `branch_products:update` for the online switch, limited to the actor's own branch unless the actor is `admin`/`super_admin` (`canAccessBranch` in `lib/rbac/branch.ts`). Every page and route checks permissions itself.
- Screen access: `products:read` OR `branch_products:read`. Branch-only users: no editor, no Import button, own branch only.
- Match key: `products.sku` = iBS `xCode` (trimmed, case kept).
- Units: `Kilo` → `unit kg`, `soldByWeight true`; `PC` → `unit piece`, `soldByWeight false`; anything else → row error.
- Price: `FPrice` pesos → `price_cents = Math.round(p * 100)` on every active branch's `branch_products`. More than 2 decimals → row error "Price has more than 2 decimals".
- New products: offline (`is_available = false`); display name = title-cased POS name, never changed by later imports.
- Re-import: price ₱0 or iBS inactive → switch offline on every branch ("Will go offline"); price ≤ ₱1 and > ₱0 → warning only.
- Online switch refused when inactive / price ₱0 / no category, with messages "Inactive in iBS", "Price is ₱0", "Pick a category first".
- File: up to 2 MB, up to 5,000 rows. Confirm refuses when the file hash differs from the previewed one: 409 `FILE_CHANGED` "This file differs from the one you previewed. Preview it again."
- Plan limit: `plan_limits` key `products` (no row = no limit); 409 `PLAN_LIMIT` "Plan limit reached: {max} products. {fit} of {n} new items fit."
- Wording: "log in", never "sign in". UI: theme tokens, route-private components in `_components/`, shared helpers (`createCrudHooks`, `PhotoField`, `actorLabel`) first.

## Review Focus
1. A Windows-1252 export with "Ñ" in a name → decoded as "Ñ", not "�". (Task 2 test `decodes windows-1252`.)
2. Staff re-categorise a product, then re-import → the category stays. (Task 3 test `category set on create only`.)
3. A Branch Manager calls the online-switch API for another branch → 403, even though the screen hides it. (Task 5 test.)
4. Confirm after the preview, when another admin already imported the same file → no duplicates; second run reports all unchanged. (Task 4 test `confirm twice is idempotent`.)
5. A class mapped to a category that was later deleted → it shows as unmapped again and confirm is refused until mapped. (Task 4 test `deleted mapped category needs re-mapping`.)

---

### Task 1: Migration and types (migration run is gated)

**Files:**
- Modify: `prisma/schema.prisma` (`Product`, `User`, `Category`; new `PosClassMap`, `PosImport`)
- Create: `prisma/migrations/20261210090000_products_ibs/migration.sql`
- Create: `types/product.ts`

**Interfaces:**
- Produces: `Product.{posName String @map("pos_name"), posTaxCode String? @map("pos_tax_code"), updatedById String? @map("updated_by_id") @db.Uuid, lastImportedAt DateTime? @map("last_imported_at") @db.Timestamptz, updatedBy User? (relation "Product_updatedBy", onDelete SetNull)}`.
- Produces: `PosClassMap { posClass String @id @map("pos_class"); categoryId String? @db.Uuid (onDelete SetNull); storage StorageType?; skip Boolean @default(false); updatedAt @updatedAt }` → `@@map("pos_class_maps")`.
- Produces: `PosImport { id uuid(7); fileName; fileHash; created Int; updated Int; skipped Int; errors Int; wentOffline Int; importedById uuid (FK users); importedAt @default(now()) }` → `@@map("pos_imports")`.
- Produces: `types/product.ts` → `ProductRow`, `ProductBranchRow`, `ImportPreview`, `ImportResult` (fields defined in Tasks 3–5; this file holds them).

- [ ] **Step 1:** Edit the schema as above.
- [ ] **Step 2:** `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script`; write the migration: rollback comment (drop the two tables, drop the four columns), `DO $$` guard raising `'products is not empty; stop and ask'` when `products` has rows, then the generated SQL.
- [ ] **Step 3:** `npx prisma validate` → valid.
- [ ] **Step 4:** Test branch: `node scripts/with-test-db.mjs npx prisma migrate deploy` → applied; `... prisma migrate diff ... --exit-code` → 0.
- [ ] **Step 5 (GATE):** Stop. Tell Bea: target production, `products` empty, 4 new columns + 2 new tables, rollback SQL. Wait for yes. Then `npx prisma migrate status` (only this pending) → `npx prisma migrate deploy` → drift check exit 0 → `npx prisma generate` → restart preview.
- [ ] **Step 6:** Stage.

### Task 2: iBS file parser

**Files:**
- Create: `lib/ibs/parse-items.ts`
- Create: `tests/fixtures/ibs-items.tsv` (12 rows from Bea's export, `CreateBy`/`ModiBy` blanked; include `Item-00143` RIBS PORK Kilo 290, `Item-00063` TOCINO JMS PC 70, `Item-00017` LAMAS 1.00, `Item-00124` beefies 1kg `VI` withSC True, `KCP`, `Item-00085`, one row with `active` False)
- Test: `tests/unit/ibs-parse.test.ts`

**Interfaces:**
- Produces: `type IbsItem = { code: string; posName: string; posClass: string; unit: 'kg' | 'piece'; priceCents: number; taxCode: string | null; active: boolean; seniorDiscount: boolean; barcode: string | null; reorder: number; line: number }`
- Produces: `type RowError = { line: number; code: string | null; message: string }`
- Produces: `parseIbsItems(bytes: Uint8Array): { items: IbsItem[]; errors: RowError[] }` — throws `HttpError(400, 'BAD_FILE', …)` for whole-file problems.
- Produces: `fileHash(bytes: Uint8Array): string` (sha256 hex).

- [ ] **Step 1: Failing tests** in `tests/unit/ibs-parse.test.ts`:
  - `parses the fixture` → 12 items; RIBS PORK `{ unit: 'kg', priceCents: 29000, posClass: 'PORK' }`; TOCINO `{ unit: 'piece', priceCents: 7000 }`; beefies `{ taxCode: 'VI', seniorDiscount: true }`.
  - `treats \N and blank as empty` → barcode null.
  - `accepts comma CSV with quotes` → `"BEEF, RIBS"` keeps the comma.
  - `decodes windows-1252` → bytes `0xD1` in a name give "Ñ".
  - `strips a UTF-8 BOM`; `matches headers case-insensitively`; `accepts 1/0 booleans`.
  - `missing header` → throws 400 "Missing column xCode. Export with column names ticked."
  - `duplicate code` → both rows in `errors` "Code KCP appears twice"; neither in `items`.
  - `unknown unit "Box"` → error "Unknown unit Box (use Kilo or PC)".
  - `price "250.505"` → error "Price has more than 2 decimals"; `"abc"` → "Price is not a number".
  - `over 5,000 rows` → 400 "Too many rows (max 5,000)".
- [ ] **Step 2:** `pnpm vitest run tests/unit/ibs-parse.test.ts` → FAIL (module missing).
- [ ] **Step 3:** Implement. Separator = tab if the header line contains a tab, else comma (RFC 4180 quoting). Decode with `TextDecoder('utf-8', { fatal: true })`, fall back to `'windows-1252'`. Hand-written parser, no new dependency.
- [ ] **Step 4:** Tests PASS.
- [ ] **Step 5:** Stage.

### Task 3: Import planner (pure)

**Files:**
- Create: `lib/ibs/plan-import.ts`
- Test: `tests/unit/ibs-plan.test.ts`

**Interfaces:**
- Consumes: `IbsItem`, `RowError` (Task 2).
- Produces: `type ExistingProduct = { id; sku; posName; unit; priceCents: number | null; posTaxCode; isActive; specialDiscountEligible; barcode; online: boolean }`
- Produces: `type ClassMap = { posClass: string; categoryId: string | null; storage: StorageType | null; skip: boolean }`
- Produces: `type ImportPlan = { create: IbsItem[]; update: { id: string; item: IbsItem; changes: FieldChange[]; unitChanged: boolean }[]; unchanged: number; skipped: IbsItem[]; errors: RowError[]; goOffline: { id: string; sku: string; reason: 'price_zero' | 'inactive' }[]; warnings: { sku: string; message: string }[]; notInFile: { id: string; sku: string }[]; unmappedClasses: string[] }`, `type FieldChange = { field: 'posName' | 'price' | 'unit' | 'active' | 'seniorDiscount' | 'tax' | 'barcode'; from: string; to: string }`.
- Produces: `planImport(items: IbsItem[], errors: RowError[], existing: ExistingProduct[], maps: ClassMap[]): ImportPlan`
- Produces: `titleCase(posName: string): string`

- [ ] **Step 1: Failing tests**:
  - `new items go to create`; `identical items count as unchanged`.
  - `price change listed` → `changes` has `{ field: 'price', from: '₱290.00', to: '₱300.00' }`.
  - `skip class` → item in `skipped`, not in `create`.
  - `class with no map or null category and not skip` → in `unmappedClasses`.
  - `online product priced 0 → goOffline price_zero`; `online product inactive → goOffline inactive`; `offline product priced 0 → not in goOffline`.
  - `price 1.00 → warning "Price ₱1.00 looks like a placeholder"`.
  - `existing product missing from file → notInFile`.
  - `unit change → unitChanged true, warning "Unit changes from kg to piece; weight settings will be cleared"`.
  - `category set on create only` → planner never emits a category change for existing products.
  - `titleCase('RIBS PORK') === 'Ribs Pork'`; `titleCase('DD 10KG') === 'DD 10kg'`; `titleCase('TJ CHEESEDOG 230G') === 'TJ Cheesedog 230g'` (words of ≤ 2 letters stay upper case; number+unit tokens lower-case the unit).
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** PASS. **Step 5:** Stage.

### Task 4: Import service, class maps and API

**Files:**
- Create: `prisma/helper/product.ts`, `services/product-import.ts`, `schema/product.ts`
- Create: `app/api/admin/products/import/preview/route.ts`, `app/api/admin/products/import/confirm/route.ts`, `app/api/admin/pos-class-maps/route.ts`
- Test: `tests/unit/product-import.test.ts` (mocked helper, like `cuts` tests), `tests/db/product-import.db.test.ts` (test branch)

**Interfaces:**
- Consumes: Tasks 2–3.
- Produces: `previewImport(actor, file: { name: string; bytes: Uint8Array }): Promise<ImportPreview>` where `ImportPreview = ImportPlan-derived counts + lists + { fileHash; classes: { posClass; itemCount; map: ClassMap | null }[]; lastImport: { at; byLabel } | null }`.
- Produces: `saveClassMaps(actor, maps: ClassMap[]): Promise<void>` — validates category ids exist; `skip` true needs no category; otherwise category and storage required ("Pick a category and storage, or tick Don't import").
- Produces: `confirmImport(actor, file, expectedHash: string): Promise<ImportResult>` with `ImportResult = { created; updated; unchanged; skipped; errors; wentOffline; importId }`.
- Routes: preview/confirm `POST` multipart (`file`, confirm also `fileHash`), `requirePermission('products','create')` and `can(actor,'products','update')` else 403; class maps `PUT` with `requirePermission('products','update')`. File > 2 MB → 413 "File is over 2 MB".

- [ ] **Step 1: Failing unit tests**: `refuses a different file` (409 FILE_CHANGED); `refuses unmapped classes` (409 `UNMAPPED` "Map these iBS classes first: PORK, BEEF"); `plan limit` (limit 2, 3 new → 409 PLAN_LIMIT "… 2 of 3 new items fit."); `creates offline branch rows for every active branch`; `price updates every branch row`; `creates missing branch rows offline`; `unit change clears weightChoicesG/minWeightG/estWeightG`; `goOffline sets is_available false`; `records a pos_imports row`; `sets updatedById and lastImportedAt`.
- [ ] **Step 2: Failing DB tests** (test branch): `confirm twice is idempotent` (second result `{ created: 0, updated: 0, unchanged: 12 }`); `deleted mapped category needs re-mapping` (delete the category → preview lists the class in `unmappedClasses`).
- [ ] **Step 3:** Run both → FAIL.
- [ ] **Step 4:** Implement. Confirm runs in one `prisma.$transaction` with `pg_advisory_xact_lock(hashtext('product_import'))` first; re-reads existing products inside it; `product_categories` link and `storage` from the map only for created products.
- [ ] **Step 5:** `pnpm test` and `pnpm test:db` → PASS. **Step 6:** Stage.

### Task 5: Products service, online switch and API

**Files:**
- Modify: `prisma/helper/product.ts`, `schema/product.ts`
- Create: `services/products.ts`, `app/api/admin/products/route.ts`, `app/api/admin/products/[id]/route.ts`, `app/api/admin/products/[id]/photos/route.ts`, `app/api/admin/products/[id]/branches/[branchId]/route.ts`, `hooks/use-products.ts`
- Test: `tests/unit/products-service.test.ts`, `tests/unit/products-route.test.ts`

**Interfaces:**
- Produces: `listProducts(actor): Promise<ProductRow[]>` — `ProductRow = { id; sku; name; posName; posTaxCode; unit; soldByWeight; isActive; specialDiscountEligible; barcode; description; size; storage; categoryId; categoryName; cutOptionIds: string[]; weightChoicesG: number[]; minWeightG: number | null; photos: { id; url; sortOrder }[]; branches: ProductBranchRow[]; lastImportedAt; updatedByName }`, `ProductBranchRow = { branchId; branchName; priceCents; isAvailable }`. Branch-only actors get only their branch in `branches`.
- Produces: `updateProduct(actor, id, input: UpdateProductInput)` — website fields only: `name` (1–80), `description` (≤ 1000), `size` (≤ 40), `categoryId`, `storage`, `cutOptionIds` (must be active and offered on the product's top-level category → "Cut not offered on this category"), `weightChoicesG` (sold-by-weight only, each 50–20,000, ≤ 8 values), `minWeightG` (sold-by-weight only, 50–20,000). Unknown keys (`sku`, `price`, `posName`, …) → 400 "This comes from iBS and can't be edited here".
- Produces: `setOnline(actor, productId, branchId, online: boolean)` — `requirePermission('branch_products','update')` + `canAccessBranch` else 403; refusals from Global Constraints (409 `NOT_SELLABLE`).
- Produces: photo add/remove/reorder, max 4 ("Up to 4 photos"), via `uploadCatalogPhoto('products', …)`; deletes the stored file after the row is gone.
- Produces: `useProducts`, `useUpdateProduct`, `useSetOnline`, `useProductPhotos` hooks.

- [ ] **Step 1: Failing tests**: branch manager `setOnline` own branch → ok; other branch → 403; `updateProduct` by branch-only actor → 403; iBS field in body → 400; `setOnline` with price 0 / inactive / no category → 409 with the exact messages; cut not offered → 400; weight fields on a piece product → 400 "Only for products sold by weight"; fifth photo → 400.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** Stage.

### Task 6: Import screen

**Files:**
- Replace: `app/internal/catalog/import/page.tsx` (server page: `requireInternal`; `can(products,create)` and `can(products,update)` else `redirect('/unauthorized')`)
- Create: `app/internal/catalog/import/_components/import-wizard.tsx`, `class-map-table.tsx`, `preview-list.tsx`

- [ ] **Step 1:** Step 1 card: the SQLyog query `SELECT * FROM mydinein.inv_refitem;`, "Tick **Add column names** when exporting", file picker (CSV/TSV/TXT, 2 MB).
- [ ] **Step 2:** Step 2: class map table (class, item count, category select, storage select, Don't import checkbox, Save mapping), then sections New / Changed (field from → to) / Will go offline / Warnings / Not in this iBS export / Skipped / Errors (line + message), unchanged count.
- [ ] **Step 3:** Confirm button disabled while classes are unmapped; result summary with link to Products.
- [ ] **Step 4:** Browser check on 3101 (test DB) with the fixture: preview, map classes, confirm, re-preview shows all unchanged. Screenshot. **Step 5:** Stage.

### Task 7: Products screen, e2e and docs

**Files:**
- Replace: `app/internal/catalog/products/page.tsx` (server page: `products:read` OR `branch_products:read` else `/unauthorized`; passes `perms` `{ edit, import, switchBranchIds }`)
- Create: `app/internal/catalog/products/_components/products-manager.tsx`, `product-list.tsx`, `product-editor.tsx`
- Modify: `app/internal/catalog/_components/catalog-tabs.tsx` (Products tab visible with either permission)
- Test: `tests/e2e/products.spec.ts`

- [ ] **Step 1:** Header: count, "Last import … by Role · Name", Import from iBS button (import perms only). Filters: search (name, code), category, All / Online / Offline / Inactive in iBS.
- [ ] **Step 2:** Row and editor per the spec sketch; iBS block read-only with "From iBS" label; online switch per visible branch.
- [ ] **Step 3: e2e** (test DB): admin imports the fixture, maps classes, switches RIBS PORK online; ₱1 LAMAS can be switched (warning only) but a ₱0 product can't; Branch Manager logs in, sees the list without editor or Import, switches own branch, has no switch for another branch.
- [ ] **Step 4:** `pnpm test`, `pnpm test:db`, `pnpm lint`, `npx tsc --noEmit`, `pnpm test:e2e:testdb` (stop 3100, start 3101 first) → all pass.
- [ ] **Step 5:** Browser check on production preview (3100): page loads empty with the Import button; no import run on production without Bea. **Step 6:** Stage; report to Bea.
