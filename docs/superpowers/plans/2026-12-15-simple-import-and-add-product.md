# Simple iBS import and Add product: build steps

> **For agentic workers:** run with superpowers:executing-plans. Steps use checkboxes.

**Goal:** One import screen grouped by category, an Add product form, and product rows for new branches.
**Architecture:** Pure rules in `lib/ibs/` shared by the browser and the server; one service transaction with grouped writes.
**Tech stack:** Next.js 16, Prisma 7, Zod 4, TanStack Query, Vitest, Playwright.
**Spec:** `docs/superpowers/specs/2026-12-15-simple-import-and-add-product-design.md` (approved by Bea 2026-12-15)

## Global constraints
- No migration. `pos_class_maps` stays, unused.
- Test database only. Never production. Nothing is committed; leave the changes for Bea's approval.
- Follow the approved Suppliers/Products layers. Say "login", never "sign in".
- The number of queries in an import must not grow with the number of items.
- A price of ₱1 or less is a placeholder: inactive on import, refused online.

## Review focus
1. Same item imported by two people at once: created once, the other sees "already in the webapp".
2. Tampered rows (unknown code, bad price, deleted category): 400, nothing saved.
3. Codes that differ only by upper/lower case: treated as the same item.
4. No active branch: refused with a clear message, because the price would have nowhere to go.
5. A fixed product breaks again, or a good one is broken while editing: Import stays disabled and says why.

### Task 1: Import rules, grouped saving, routes
**Files:** `lib/ibs/parse-items.ts`, `lib/ibs/plan-import.ts`, `services/product-import.ts`, `services/product-rows.ts` (new),
`services/categories.ts`, `prisma/helper/product.ts`, `prisma/helper/category.ts`, `schema/product.ts`, `types/product.ts`,
`app/api/admin/products/import/*`; delete `app/api/admin/pos-class-maps`.
**Produces:**
- `guessCategory(posClass, posName, priceCents)`, `guessStorage(posClass)`, `parsePrice(text): number | null`
- `checkRow(row, inactiveInIbs): { problems: string[]; notices: string[]; active: boolean }`
- `startRows(rows, topCategories, canCreate): DraftRow[]`
- `addBranchRows(rows, actorId, tx)` and `fillBranchProducts(actorId, branchId, tx)`
- `confirmImport(actor, file, hash, rows, { canCreateCategories }): ImportResult`

- [ ] Failing unit tests for the rules, the service and the routes; see them fail; build; see them pass.
- [ ] Failing DB tests: import, import twice, two at once, all-or-nothing, category reuse, equal query count for 10 and 100 items.

### Task 2: Import screen
**Files:** `app/internal/catalog/import/_components/` (`import-wizard.tsx`, `category-group.tsx`, `import-row.tsx`), `hooks/use-products.ts`;
delete `class-map-table.tsx`, `preview-list.tsx`.
- [ ] Browser test: open a category, edit name/price/UOM, fix a warning, import, and the "Also change these in iBS" list.

### Task 3: Add and Edit product
**Files:** `schema/product.ts`, `services/products.ts`, `app/api/admin/products/route.ts`, `products/_components/product-create.tsx` (new),
`product-editor.tsx`, `product-list.tsx`, `products-manager.tsx`.
- [ ] Unit tests: duplicate code in any case, price above ₱1, Active off takes it offline, ₱1 refused online.
- [ ] Browser test: add a product, see the iBS card, switch an inactive product on.

### Task 4: New branches
**Files:** `services/branches.ts`.
- [ ] Unit test: filled on create-as-active and on change to active only. DB test: prices copied, offline, history written.

### Task 5: Full check
- [ ] `pnpm test`, `pnpm test:db`, `npx tsc --noEmit`, `pnpm lint`, `pnpm test:e2e:testdb`, then a fresh review of the diff.
