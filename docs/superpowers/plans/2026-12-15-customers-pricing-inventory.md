# Customers, Price Lists and Inventory Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move the back-office Customers, Price Lists and Inventory screens from demo data to the real database.

**Architecture:** Copy the supervisor-approved Suppliers/Products layering for each module: server `page.tsx` → client `_components/*-manager.tsx` → `hooks/use-*.ts` → `app/api/admin/**/route.ts` → `services/*.ts` → `prisma/helper/*.ts`, with Zod in `schema/`, types in `types/`. Stock changes always go through one inventory core (`services/inventory/stock.ts`) that does FEFO and writes the movement ledger.

**Tech Stack:** Next.js 16, Prisma 7, Zod 4, TanStack Query/Table, Tailwind 4, Vitest, Playwright, pnpm.

**Spec:** `docs/superpowers/specs/2026-12-15-customers-pricing-inventory-design.md`

## Global Constraints

- Template = Suppliers (`app/internal/suppliers`, `services/suppliers.ts`, `prisma/helper/supplier.ts`, `schema/supplier.ts`, `hooks/use-suppliers.ts`, `app/api/admin/suppliers`) and Products for branch scope. Reuse `createCrudHooks`, `useFormDialog`, `useDataTableClient`, `DataTable`, `DataTableSearch`, `PageHeader`, `FormDialog` if present. Do not copy-paste a new variant of an existing helper.
- Routes, services, helpers, schemas: **relative imports** (Vitest has no `@/`). Components may use `@/`.
- API routes: `withApi`, `requirePermission(module, action)`, Zod `.parse` of body/params; errors as `HttpError(status, code, message)`.
- Branch scope: `branchWhere(actor)` for reads, `canAccessBranch(actor, branchId)` for writes (403 "You can only change your own branch").
- Money integer centavos; price range ₱0.01–₱1,000,000.00. Stock integer base units: grams when `product.unit = 'kg'`, else count. kg inputs allow 3 decimals.
- "Today" for expiry = Asia/Manila calendar date.
- `inventory_movements`, `audit_logs`: insert only.
- Wording: "Login"/"log in", never "sign in". Plain short copy.
- Tests: unit `pnpm test`, real DB `pnpm test:db` (Neon `test` branch), e2e `node scripts/with-test-db.mjs playwright test <spec>` against dev server on 3101. **Never production** (`ep-misty-credit-biqqi1z6`).
- **No `git commit`, no `git push`.** Stage with `git add` only. Never stage `next-env.d.ts`, `test-results/`, `.env*`.
- Only one `next dev` at a time; don't run `next build` while a dev server runs.

## Review Focus

1. Two staff edit the same price / same stock at once → second gets a clear 409, never a lost update or negative stock.
2. Branch staff calling the API with another branch's id (price, adjust, receive, count, transfer) → 403.
3. Expired batches: never counted as on hand, never used for sales/transfers/negative corrections; batch expiring **today** still counts (Manila date).
4. Weighed product typed as `1.255` kg → 1255 g stored; `0.0004` kg → rejected (rounds to 0).
5. iBS re-import after staff changed a price → price unchanged, preview shows an info note, product not switched offline because iBS price is 0.

---

### Task 1: Customers (view + suspend)

**Files:**
- Create: `types/customer.ts`, `schema/customer.ts`, `prisma/helper/customer.ts`, `services/customers.ts`, `hooks/use-customers.ts`, `app/api/admin/customers/route.ts`, `app/api/admin/customers/[id]/route.ts`, `app/internal/customers/_components/{customers-manager,columns,customer-profile}.tsx`
- Modify: `app/internal/customers/page.tsx` (replace demo with server page), `constants/query-keys.ts` (`customers`)
- Test: `tests/unit/customers-route.test.ts`, `tests/unit/customer-schema.test.ts`, `tests/db/customers.db.test.ts`, `tests/e2e/customers.spec.ts`

**Interfaces:**
- Produces: `listCustomers(): Promise<CustomerRow[]>`; `setCustomerStatus(actor, id, status: 'active'|'suspended'): Promise<{id}>`; `CustomerRow = { id (customer id), userId, firstName, lastName, username, email, emailVerified, mobile, status: 'active'|'suspended'|'deactivated', suspendedByPlatform, createdAt, walletBalanceCents, ordersCount, addresses: {id,label,line,isDefault}[] }`. `customerStatusSchema = z.object({ status: z.enum(['active','suspended']) })`.

- [ ] **Step 1: Failing tests.** Route test (mock `requirePermission` + service like `suppliers-route.test.ts`): GET checks `('users','read')`; PATCH checks `('users','update')`; PATCH body `{status:'deactivated'}` → 400; bad id → 400; **branch_staff actor → 403** (page/API refuse non all-branch users: implement as a `requireAllBranches(actor)` check in the service or route, 403 "Only Admins can manage customers"). Schema test: `active`/`suspended` pass, others fail. DB test: create user+customer+address+wallet fixture; `listCustomers` returns it with `walletBalanceCents` and 1 address; `setCustomerStatus(…,'suspended')` sets `users.status='suspended'`, deletes that user's `sessions`, inserts one `audit_logs` row (`entity:'customer'`, `action:'suspend'`); reactivating a `suspendedByPlatform` customer → 409.
- [ ] **Step 2:** Run → FAIL (modules missing).
- [ ] **Step 3:** Implement. Reuse the session-ending code path from `services/access/users.ts` (extract a shared helper if it is private) rather than writing a second one. Page: `requireInternal`, `can(actor,'users','read')` and all-branch, else `redirect('/unauthorized')`. Manager: DataTable (name, username, email, mobile, status pill, joined, addresses count, wallet ₱, orders), status chips All/Active/Suspended/Deactivated, search, "Export CSV" (client, filtered rows), row click → `customer-profile.tsx` Sheet (contact, email verified, addresses with Default badge, wallet, "No orders yet"), Suspend/Reactivate button with confirm dialog when `perms.update`.
- [ ] **Step 4:** `pnpm test tests/unit/customers-route.test.ts tests/unit/customer-schema.test.ts` and `pnpm test:db tests/db/customers.db.test.ts` → PASS.
- [ ] **Step 5:** e2e `customers.spec.ts`: admin logs in, opens `/internal/customers`, finds fixture customer by search, opens profile, suspends (status pill "Suspended"), reactivates. → PASS.
- [ ] **Step 6:** `pnpm test`, `npx tsc --noEmit` → clean. `git add` the files (no commit).

### Task 2: Price Lists + iBS import prices

**Files:**
- Create: `types/pricing.ts`, `schema/pricing.ts`, `prisma/helper/pricing.ts`, `services/pricing.ts`, `hooks/use-pricing.ts`, `app/api/admin/pricing/route.ts` (GET grid), `app/api/admin/pricing/prices/route.ts` (PATCH set prices), `app/api/admin/pricing/bulk/preview/route.ts` (POST), `app/api/admin/pricing/bulk/route.ts` (POST apply), `app/api/admin/pricing/history/route.ts` (GET), `app/internal/catalog/pricing/_components/{pricing-manager,prices-tab,price-dialog,bulk-tab,history-tab}.tsx`, `lib/manila-date.ts` (if no equivalent exists; shared with Task 3)
- Modify: `app/internal/catalog/pricing/page.tsx`, `services/product-import.ts`, `services/ibs-plan.ts` (or wherever the plan diff lives), `constants/query-keys.ts`, `docs/superpowers/specs/2026-12-09-products-ibs-design.md` (add "Superseded 2026-12-15: webapp owns prices; import sets prices for new products only")
- Test: `tests/unit/pricing-schema.test.ts`, `tests/unit/pricing-route.test.ts`, `tests/unit/bulk-price.test.ts`, `tests/unit/ibs-plan.test.ts` (update), `tests/db/pricing.db.test.ts`, `tests/db/product-import.db.test.ts` (update), `tests/e2e/pricing.spec.ts`

**Interfaces:**
- Produces: `recordPriceChange(tx, {actorId, branchProductId, branchId, oldCents, newCents})` in `prisma/helper/pricing.ts` (writes the `audit_logs` row; used by Task 2 import too). `listPriceGrid(actor): Promise<{branches: {id,name}[]; rows: PriceRow[]}>`, `PriceRow = { productId, sku, name, categoryId, categoryName, isActive, unit, prices: Record<branchId, {branchProductId, priceCents}> }`. `setPrices(actor, {productId, prices: {branchId, oldCents, newCents}[]})`. `bulkPreview(actor, BulkInput): BulkLine[]` and `bulkApply(actor, {lines: {branchProductId, oldCents, newCents}[]})`. Pure `computeBulkPrice(oldCents, {direction:'raise'|'lower', mode:'percent'|'peso', amount:number, round:'none'|'peso'}): number`. `listPriceHistory(actor, {from: 'YYYY-MM-DD', to, branchId?}): PriceChange[]`.

- [ ] **Step 1: Failing tests.** `bulk-price.test.ts`: `computeBulkPrice(10000,{raise,percent,10,none})=11000`; `(10050,{raise,percent,10,peso})=11100` (11055→round half up to whole peso); `(500,{lower,peso,10,none})=-500` (caller flags <1 as error); `(999,{lower,percent,33.3,none})=666` (round half up centavo). Schema: price `0` and `1000000.01` rejected, `"250.505"` rejected (>2 decimals), `0.01` ok; bulk amount > 0, percent ≤ 100 when lowering. Route: GET checks `('branch_products','read')`, writes check `('branch_products','update')`. DB: `setPrices` updates and writes one audit row per changed branch; stale `oldCents` → 409 `PRICE_CHANGED` and nothing saved; branch staff setting another branch → 403; `bulkApply` all-or-nothing; history returns the rows within the Manila date range. Import DB/unit: re-import with a different price leaves existing `price_cents` unchanged, preview item has `priceNote` "iBS price ₱X differs from the webapp", iBS price 0 on an existing online product does **not** put it in `goOffline`; a new product still gets the iBS price and one `price_change` audit row per branch.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. Concurrency: inside `$transaction`, `updateMany({where:{id, priceCents: oldCents}})`; count 0 → throw 409. UI per spec §5 tabs via `?tab=`; Prices tab columns limited to branches from `branchWhere`; History header "Retype these into the iBS POS." with CSV export.
- [ ] **Step 4:** Unit + DB tests above → PASS; existing `ibs-*`/`product-import*` tests updated, all PASS.
- [ ] **Step 5:** e2e `pricing.spec.ts`: admin edits one product's price at one branch, sees it in Changed prices; bulk raise 10% on a fixture category previews then applies. → PASS.
- [ ] **Step 6:** `pnpm test`, `pnpm test:db`, `npx tsc --noEmit` → clean. `git add`.

### Task 3: Inventory core + Stock levels + Movements

**Files:**
- Create: `types/inventory.ts`, `schema/inventory.ts`, `prisma/helper/inventory.ts`, `services/inventory/stock.ts` (core), `services/inventory/levels.ts`, `services/inventory/movements.ts`, `hooks/use-inventory.ts`, routes `app/api/admin/inventory/levels/route.ts` (GET `?branchId=`), `.../batches/route.ts` (GET `?branchProductId=`), `.../adjust/route.ts` (POST), `.../write-off/route.ts` (POST), `.../reorder-point/route.ts` (PATCH), `.../movements/route.ts` (GET), `app/internal/inventory/_components/{inventory-manager,branch-picker,stock-tab,batches-sheet,adjust-dialog,movements-tab}.tsx`
- Modify: `app/internal/inventory/page.tsx` (server page, tabs via `?tab=`; receiving/count/transfers tabs show "Coming in this build" until Tasks 4–6), `constants/query-keys.ts`
- Test: `tests/unit/inventory-schema.test.ts`, `tests/unit/stock-status.test.ts`, `tests/unit/inventory-route.test.ts`, `tests/db/inventory-stock.db.test.ts`, `tests/e2e/inventory.spec.ts`

**Interfaces:**
- Produces (core, all take a Prisma tx): `takeStock(tx, {branchProductId, quantity, type, reason?, userId, refs?}): Promise<{batchId, quantity, expiryDate}[]>` (FEFO, `SELECT … FOR UPDATE` on that product's non-expired batches via `$queryRaw`, 409 `NOT_ENOUGH_STOCK` "Only X left", writes one movement per batch touched with negative qty); `addStock(tx, {branchProductId, quantity, expiryDate, batchCode?, unitCostCents?, type, reason?, userId, receivingLineId?, refs?}): Promise<{batchId}>` (new batch + positive movement); `onHand(batches, today)`; `stockStatus({onHand, reorderPoint, expiredQty}): ('in_stock'|'low'|'out'|'expired')[]` (pure; expired can co-exist). `toBaseUnits(unit, input: string): number` and `fromBaseUnits(unit, qty): string` in `schema/inventory.ts`. `refs` = `{receivingId?, stockCountId?, transferId?}`.
- `StockRow = { branchProductId, productId, sku, name, categoryName, unit, onHand, expiredQty, reorderPoint, statuses }`.

- [ ] **Step 1: Failing tests.** Pure: `toBaseUnits('kg','1.255')=1255`, `('kg','0.0004')` throws, `('piece','2.5')` throws, `('piece','3')=3`; `stockStatus` low when onHand ≤ reorder and > 0, out when 0, expired flag when expiredQty>0. DB (fixture branch + product + 3 batches: expired yesterday 500, expires today 300, expires next week 1000): on hand = 1300; `takeStock` 400 takes 300 from today's then 100 from next week's, 2 movements; `takeStock` 2000 → 409 and nothing changed; two concurrent `takeStock` 1000 calls → one succeeds, one 409, final on hand 300; write-off moves the 500 expired to 0 with an `expiry_write_off` movement; adjust add needs expiry date; branch staff on another branch → 403.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement per spec §6 tabs 1 and 3. Admin branch picker (all-branch users), branch staff fixed to own branch. Movements: filters type/date/product search/hide sales, limit 500, CSV.
- [ ] **Step 4:** Tests → PASS.
- [ ] **Step 5:** e2e: admin opens Inventory, adjusts a fixture product (+2 kg with expiry), sees on hand and a movement row. → PASS.
- [ ] **Step 6:** `pnpm test`, `pnpm test:db`, `tsc` → clean. `git add`.

### Task 4: Receiving

**Files:** Create `services/inventory/receiving.ts`, routes `app/api/admin/inventory/receivings/route.ts` (GET list `?branchId=`, POST create), `_components/{receiving-tab,receive-dialog}.tsx`; modify `prisma/helper/inventory.ts`, `schema/inventory.ts`, `types/inventory.ts`. Tests: `tests/unit/receiving-schema.test.ts`, `tests/db/inventory-receiving.db.test.ts`, extend `tests/e2e/inventory.spec.ts`.

**Interfaces:** Consumes `addStock`. Produces `receiveStock(actor, ReceiveInput): Promise<{id, number}>`; `ReceiveInput = { branchId, supplierId?, receiptNo, receivedAt, note?, lines: {branchProductId, quantity: string, unitCost: string, expiryDate, batchCode?}[] }`.

- [ ] **Step 1: Failing tests.** Schema: receiptNo required, ≥1 line, expiry required, unit cost ≥ 0. DB: posting 2 lines creates receiving `posted`, 2 lines, 2 batches, 2 `receiving` movements with `receivingId`; number `RCV-<branchcode>-<YYYYMMDD>-0001` then `-0002` same day; inactive supplier → 400; a line whose branch product is from another branch → 400; branch staff other branch → 403.
- [ ] **Step 2–6:** FAIL → implement → PASS → e2e "receive 1 line, on hand goes up" → full suites + tsc → `git add`.

### Task 5: Stock take

**Files:** Create `services/inventory/counts.ts`, routes `app/api/admin/inventory/counts/route.ts` (GET, POST start), `.../counts/[id]/route.ts` (PATCH lines, POST complete via `?action=complete` or separate `complete/route.ts`), `_components/count-tab.tsx`. Tests: `tests/db/inventory-count.db.test.ts`, unit schema/route tests, extend e2e.

**Interfaces:** Consumes `takeStock`, `addStock`. Produces `startCount(actor, branchId)`, `saveCountLines(actor, id, {branchProductId, counted: string|null, expiryDate?}[])`, `completeCount(actor, id)`.

- [ ] **Step 1: Failing tests.** Second start for same branch while one is in progress → 409; complete with an uncounted line → 400; counted < expected → `count_correction` negative via FEFO; counted > expected → added to latest-expiring non-expired batch; counted > expected with no batch and no expiry date → 400 "Enter an expiry date"; completed count can't be edited (409); expected qty is the snapshot at start (a sale after start does not change it — record this as accepted behavior).
- [ ] **Step 2–6:** FAIL → implement → PASS → e2e "start, count one line lower, complete, movement shows" → suites + tsc → `git add`.

### Task 6: Transfers (migration on TEST database only)

**Files:** Modify `prisma/schema.prisma` (models `StockTransfer`, `StockTransferLine`, enum `TransferStatus`, `MovementType` + `transfer_out`/`transfer_in`, `InventoryMovement.transferId`); create `prisma/migrations/20261215090000_stock_transfers/migration.sql` and `down.sql` beside it; `services/inventory/transfers.ts`, routes `app/api/admin/inventory/transfers/route.ts` (GET, POST send/request), `.../transfers/[id]/route.ts` (POST `{action:'dispatch'|'decline'|'receive'}`), `_components/{transfers-tab,transfer-dialog}.tsx`. Tests: `tests/db/inventory-transfer.db.test.ts`, unit schema/route tests, extend e2e.

**Interfaces:** Consumes `takeStock` (returns taken batches → stored on line `batches Json` `[{quantity, expiryDate}]`), `addStock`. Produces `createTransfer(actor, {mode:'send'|'request', fromBranchId, toBranchId, note?, lines:{productId, quantity: string}[]})`, `actOnTransfer(actor, id, action)`.

- [ ] **Step 1:** Write schema + migration SQL (+ `down.sql`). `pnpm exec prisma validate`.
- [ ] **Step 2: Apply to TEST only.** `node scripts/with-test-db.mjs npx prisma migrate deploy` → "applied 20261215090000_stock_transfers"; drift: `node scripts/with-test-db.mjs npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` → exit 0; `pnpm exec prisma generate`. **Never run `migrate deploy` without `with-test-db.mjs`.**
- [ ] **Step 3: Failing tests.** from = to → 400; send: stock leaves sender via FEFO (`transfer_out`, `transferId` set), status `dispatched`; receive by receiving branch: new batches with the same expiries, `transfer_in`, status `received`; receive by the sender → 403; request → dispatch by sender works, by requester → 403; decline only while `requested`; dispatching more than on hand → 409 and status stays `requested`; product not listed at destination branch → creates nothing and 400 "Not sold at <branch>".
- [ ] **Step 4–6:** implement → PASS → e2e "send 1 kg from branch A, receive at B" → suites + tsc → `git add` (schema, migration, down.sql, code).

### Task 7: Sidebar + wrap-up

**Files:** Modify `app/internal/_components/sidebar.tsx` (Price Lists → real module check `branch_products:read`, Inventory → `inventory:read`, Customers → `users:read` and all-branch; follow how Suppliers/Products items are gated there).

- [ ] **Step 1:** Unit or e2e assertion that an Order Desk role (inventory:read, branch_products:read, no users) sees Inventory and Price Lists but not Customers.
- [ ] **Step 2:** Implement → PASS. Full: `pnpm test`, `pnpm test:db`, all touched e2e specs, `npx tsc --noEmit`, `pnpm lint` → record results. `git add`.
