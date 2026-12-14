# Create Categories from iBS Classes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On the iBS import screen, let a class map to a new category (per row or all at once), created when the mapping is saved.

**Architecture:** A class map row may carry `newCategoryName` instead of `categoryId`. `saveClassMaps` creates or reuses top-level categories (one per distinct name, case-insensitive) inside its existing transaction, then saves the maps. The class table gets a "+ New category" option, a name box and a fill-all button.

**Tech Stack:** Next.js 16, Prisma 7, Zod 4, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-09-ibs-auto-categories-design.md` (adds to `2026-12-09-products-ibs-import-design.md`).

## Global Constraints
- No migration. No commits (stage only). Never run anything on production.
- New categories: top level, `isActive` (shown in app) **false**, `coldChainRequired = storage !== 'shelf'`, colour from `NEW_CATEGORY_COLORS` taken in turn, created by/updated by the actor.
- Default name = `titleCase(posClass)` from `lib/ibs/plan-import.ts` (`JMS PRODUCT` → "Jms Product").
- Same new name (case-insensitive, trimmed) on several rows → one category. A name equal to an existing top-level category → reuse it.
- Copy (exact): option "+ New category"; button "New category for each unmapped class"; blank name "Enter a category name"; no permission 403 "You can't create categories"; toast "Mapping saved · N categories created" (N = 0 → "Mapping saved").
- Creating categories needs `categories:create` on top of `products:update`.

## Review Focus
- Two tabs save the same new name at once → one category (lock the top-level group first, then find-or-create).
- `newCategoryName` sent together with a `categoryId` → `categoryId` wins, nothing created.
- A row ticked "Don't import" that still has a new name → nothing created.
- A name over 60 characters → 400 with the category name rule, no partial creation.
- Filling all, then un-ticking one row back to an existing category → only the remaining names are created.

---

### Task 1: Schema and service

**Files:**
- Modify: `schema/product.ts` (classMapSchema), `types/product.ts` (`ClassMap` gains `newCategoryName?: string`), `services/categories.ts`, `services/product-import.ts`, `app/api/admin/pos-class-maps/route.ts`
- Test: `tests/unit/product-import.test.ts`, `tests/unit/product-import-route.test.ts`, `tests/unit/ibs-parse.test.ts` (schema cases), `tests/db/product-import.db.test.ts`

**Interfaces:**
- Produces: `classMapSchema` field `newCategoryName: z.string().trim().max(60).optional()`; refine: `skip || (storage !== null && (categoryId !== null || newCategoryName !== undefined))`; a `newCategoryName` of `''` with no categoryId and not skip → issue "Enter a category name" on path `newCategoryName`.
- Produces: `export const NEW_CATEGORY_COLORS: readonly string[]` (8 hex colours) and `export async function findOrCreateTopCategory(actor: SessionUser, name: string, coldChainRequired: boolean, tx: Tx): Promise<{ id: string; created: boolean }>` in `services/categories.ts`. The caller locks the top-level group (`lockGroup(null, tx)`) once before the first call.
- Produces: `saveClassMaps(actor, maps, { canCreateCategories: boolean }): Promise<{ created: number }>`; the route answers `{ ok: true, created }`.

- [ ] **Step 1: Failing tests**
  - schema: `{posClass:'PORK', categoryId:null, storage:'fresh', skip:false, newCategoryName:'Pork'}` valid; same with `newCategoryName:''` → message "Enter a category name".
  - service `saveClassMaps`:
    - "creates one category for two rows with the same new name": rows FROZEN and FROZEN JOWL, both "Frozen" → `findOrCreateTopCategory` called once and both maps saved with its id; returns `{ created: 1 }`.
    - "categoryId wins over a new name": nothing created.
    - "skip rows create nothing".
    - "refuses new categories without permission": `canCreateCategories:false` → 403 "You can't create categories".
  - route: PUT checks `categories:create` via `can` only when a row has `newCategoryName`; answers `created`.
  - DB (test branch): "new name equal to an existing category reuses it" (case differs); "saving twice creates no duplicates".
- [ ] **Step 2: Run** `pnpm vitest run tests/unit/product-import.test.ts tests/unit/product-import-route.test.ts tests/unit/ibs-parse.test.ts` → FAIL (missing field/functions).
- [ ] **Step 3: Implement.** `findOrCreateTopCategory` uses `findSiblingByName(null, name, tx)` (already case-insensitive), else `insertCategory` with `uniqueSlug`, `sortOrder = siblings + 1`, colour `NEW_CATEGORY_COLORS[siblings.length % length]`. `saveClassMaps` groups new names by `name.trim().toLowerCase()`, locks, creates, rewrites rows to `categoryId`, then the existing deleted-category check and `upsertClassMaps`. `coldChainRequired` for a shared name = any of its rows not `shelf`.
- [ ] **Step 4: Run** the same unit files plus `pnpm test:db` → PASS. `npx tsc --noEmit` clean outside `.next/`.
- [ ] **Step 5: Stage** the files above.

### Task 2: Class table UI and e2e

**Files:**
- Modify: `app/internal/catalog/import/_components/class-map-table.tsx`, `import-wizard.tsx`, `app/internal/catalog/import/page.tsx` (pass `canCreateCategories = can(actor,'categories','create')`), `hooks/use-products.ts` (`useSaveClassMaps` returns `{ ok, created }`)
- Test: `tests/e2e/products.spec.ts`

**Interfaces:**
- Consumes: Task 1's `newCategoryName` field and `{ created }` answer.

- [ ] **Step 1: Failing e2e** in `products.spec.ts` (replaces the per-class picking in the first test): open Import, choose the fixture, click "New category for each unmapped class", then set every row's name to `E2E Cat ${STAMP}` except FROZEN and MANOK, which both get `E2E Frozen ${STAMP}` (the fixture has no FROZEN JOWL, so these two stand in for grouping); Save mapping → toast contains "categories created"; Categories API lists `E2E Frozen ${STAMP}` once with `showInApp` false; Import enabled. Cleanup deletes categories whose name contains `STAMP` after products are wiped.
- [ ] **Step 2: Run** `pnpm test:e2e:testdb tests/e2e/products.spec.ts` (server on 3101) → FAIL (button missing).
- [ ] **Step 3: Implement.** Select value `"__new__"` = "+ New category" (first option, only when `canCreateCategories`); picking it shows a text box (aria-label `New category name for {class}`) pre-filled with `titleCase(posClass)`. Fill-all button above the table, hidden without permission, sets every row with no category and not skip to new + default name, storage defaults to `fresh` when empty. Incomplete check counts a blank name as missing. Toast per Global Constraints.
- [ ] **Step 4: Run** e2e → 3/3 PASS; `pnpm test`, `pnpm test:db`, `npx tsc --noEmit` pass; screenshot the class table after fill-all.
- [ ] **Step 5: Stage.**
