# Customers, Price Lists and Inventory on the real database — design

Date: 2026-12-15 · Author: Claude (for Bea) · Status: approved by Bea's answers on 2026-12-15 (see §1)

## 1. Intent and decisions

Bea asked to move three back-office screens from demo data (`contexts/store`, localStorage) to the
real database: **Catalog & Stock → Price Lists, Inventory** and **Customers → Customers**.

The supervisor approved the code and folder structure of Suppliers, Branches, Categories, Cuts & prep
and Products. **That structure is the template**: copy it; do not invent a new one.

Decisions Bea made (2026-12-15), verbatim intent:

1. **The webapp is the main system ("brain").** The iBS POS only prints receipts for customers.
   This replaces the products-ibs design's "iBS owns prices".
2. **Prices reach iBS by hand for now:** staff retype price changes into iBS. The webapp gives them a
   changed-prices list to copy from.
3. **iBS import sets prices for new products only.** It never overwrites an existing branch price.
4. **Price Lists does all three:** edit price per branch, bulk % / ₱ change with preview, changed-prices
   list (history + CSV).
5. **Customers: view + suspend.** No notes, tags or segments (those need columns we don't have).
6. **Inventory Transfers: migrate the TEST database only.** The production migration waits for Bea's
   and the supervisor's approval.

Bea is asleep while this is built; every other call is Claude's and is listed as a ruling (§8).

## 2. Goals / non-goals / anti-goals

Goals
- Each screen reads and writes the real database, respects permissions and branch scope, and is
  tested (unit, real-DB on the Neon `test` branch, e2e).
- Built from the shared helpers (`createCrudHooks`, `useFormDialog`, `DataTable`, `PageHeader`, …).

Non-goals
- Orders, receipts, wallet top-ups, discounts, purchasing, reports (still demo).
- Per-channel price lists (walk-in vs app): there is no table and no agreed need.
- Automatic sync of prices into iBS.
- Customer notes, tags, segments, merge, delete.

Anti-goals (a failure even if it "works")
- Anything that touches the production database or commits/pushes without Bea's approval.
- A price changed by staff being silently overwritten by the next iBS import.
- Stock numbers that can go negative or that count expired batches as sellable.
- Any change to stock without an `inventory_movements` row (the ledger is append-only).
- Branch staff seeing or changing another branch's prices or stock.

## 3. Constraints (from the project)

- Next.js 16 App Router, Prisma 7 (`prisma/generated`), Zod 4, Tailwind 4, Vitest, Playwright, pnpm.
- Layering: `app/internal/<module>/page.tsx` (server: `requireInternal`, `can`, load data) →
  `_components/<module>-manager.tsx` (client) → `hooks/use-<module>.ts` → `app/api/admin/<module>/…/route.ts`
  (`withApi`, `requirePermission`, Zod parse) → `services/<module>.ts` → `prisma/helper/<module>.ts`.
  Types in `types/<module>.ts`, Zod in `schema/<module>.ts`.
- Vitest has no `@/` alias: routes, services, helpers and schemas use relative imports.
- Money is integer centavos (`*_cents`). Stock is an integer in base units: **grams** for products sold
  by weight (`unit = kg`), otherwise pieces/packs/trays.
- `inventory_movements` and `audit_logs` are append-only: never updated or deleted.
- Wording: "Login" / "log in", never "sign in".
- Real-DB and e2e tests run only on the Neon `test` branch (`.env.test.local`). Never production.

## 4. Customers (`/internal/customers`)

Permission: **`users:read`** to view, **`users:update`** to suspend/reactivate, and **only all-branch
users** (Admin, Super Admin). Branch-scoped staff get `/unauthorized`. *(Ruling 1.)*

List (DataTable, search, status filter All / Active / Suspended / Deactivated, CSV export of the
filtered rows): name, username, email, mobile, status, joined date, saved addresses count, wallet
balance, orders count (0 until Orders is real).

Profile (opens from a row; Sheet on the right): contact details, email verified yes/no, saved
addresses (label, full address, default badge), wallet balance, "No orders yet" placeholder.

Suspend / reactivate: confirm dialog → `PATCH /api/admin/customers/[id]` `{ status: 'suspended' | 'active' }`.
Suspending ends the customer's sessions (same as staff suspend in `services/access/users.ts`), and
the existing session guard already refuses the next login with "This account is suspended…".
Writes an `audit_logs` row (entity `customer`). A customer that LAP IT suspended
(`suspendedByPlatform`) cannot be reactivated here (same rule as staff).

## 5. Price Lists (`/internal/catalog/pricing`)

Permission: module **`branch_products`**: `read` to view, `update` to change prices. Branch staff see
and change **only their own branch** (`branchWhere` / `canAccessBranch`).

Three tabs (`?tab=prices|bulk|history`):

1. **Prices** — one row per product (active and inactive; inactive greyed), one price column per branch
   the user can see, plus category and code. Search + category filter. "Edit" opens a dialog with
   each visible branch's price and a "Same price for all branches" switch. Price must be ₱0.01 –
   ₱1,000,000.00 (2 decimals). Saving sends the old prices it showed; if any changed since, 409
   "Someone changed this price. Refresh the page." *(Optimistic check, Ruling 4.)*
2. **Bulk change** — pick a category (its subcategories included) or "All products", one branch or all
   visible branches, direction (raise / lower), amount (% or ₱), rounding (none / to whole peso).
   **Preview** lists product, branch, old → new; rows that would fall below ₱0.01 are errors and block
   saving. **Apply** sends the preview's rows with old prices; same 409 rule.
3. **Changed prices** — every price change, newest first: date, product, code, branch, old, new, by.
   Date range (default: today) + branch filter + CSV export. Header text: "Retype these into the iBS POS."

Every price change (single, bulk, and an iBS import that creates a product) writes one `audit_logs`
row per branch product: `entity = 'branch_product'`, `action = 'price_change'`,
`entityId = branch_products.id`, `branchId`, `oldValues {priceCents}`, `newValues {priceCents}`,
module `branch_products`. The history tab reads these rows. *(Ruling 3: no new table.)*

### iBS import change
- New products: price from iBS as today.
- Existing products: **branch prices are never changed.** The preview stops listing price as a
  change; it shows "iBS price ₱X differs from the webapp" as an info note instead.
- A price of ₱0 in iBS no longer switches an existing product offline (the webapp price rules).
- Update the products-ibs spec with a short "Superseded 2026-12-15" note.

## 6. Inventory (`/internal/inventory`)

Permission: module **`inventory`**: `read` view, `create` receive stock / start a count / create a
transfer, `update` adjust, write off, complete a count, dispatch/receive/cancel a transfer.
Branch scope as above; Admins pick a branch from a selector (default: first active branch).

Stock rules (TECH-STACK §8.7):
- On hand = sum of **non-expired** batch quantities (expiry date ≥ today, Asia/Manila).
- Status: In stock, Low (on hand ≤ reorder point and > 0), Out (0), Expired (has expired qty > 0).
  The Expired column/filter sits immediately right of Out.
- Taking stock out (adjust down, wastage, transfer out, negative count correction) uses the
  **earliest-expiring non-expired batch first**, locks the batch rows (`SELECT … FOR UPDATE`), and
  refuses with 409 if there is not enough. Never negative.
- Every change writes `inventory_movements` (signed quantity: + in, − out) in the same transaction.
- Weighed products: staff type kg with up to 3 decimals; stored as grams.

Tabs (`?tab=stock|receiving|movements|count|transfers`):

1. **Stock levels** — DataTable: product, code, category, on hand, reorder point, status, expired qty.
   Chips All / In stock / Low / Out / Expired. Row actions: **Batches** (sheet: batch code, received,
   expiry, qty), **Adjust** (add or remove, quantity, reason type adjustment | wastage, note required),
   **Write off expired** (all expired batches of that product → `expiry_write_off`), **Reorder point**.
   Adding stock by adjustment needs an expiry date (creates a batch).
2. **Receiving** — list of receivings (number, date, supplier, receipt no, lines, total cost) and
   "Receive stock" dialog: supplier (active only, optional), supplier's receipt no (required),
   received at (default now), note, lines (product, quantity, unit cost ₱, expiry date required,
   batch code optional; at least one line). Saves as `posted`: receiving + lines + one batch per line
   + `receiving` movements. Number `RCV-<branch code>-<YYYYMMDD>-<4-digit seq>`. *(Ruling 5: no
   approval step, no receipt photo.)*
3. **Movements** — newest first, server-side filters: type, date range, product search; "Hide sales".
   Shows date, product, type, signed qty, reason, by. Limit 500 rows per query; CSV export.
4. **Stock take** — "Start count" snapshots expected qty (on hand) for every branch product of the
   branch (one in-progress count per branch). Staff enter counted qty (blank = not counted yet).
   "Complete" requires every line counted; differences become `count_correction` movements: negative
   uses FEFO; positive goes into the latest-expiring non-expired batch, or, if none exists, a new
   batch whose expiry date staff must enter on that line. Past counts listed read-only.
5. **Transfers** (needs the migration, §7) — Send: sending branch picks destination + lines →
   status `dispatched`, stock leaves via FEFO (`transfer_out`). Request: receiving branch asks →
   `requested`; sending branch **Dispatch** or **Decline** (`cancelled`). Receive: receiving branch
   confirms → `received`, stock arrives as new batches keeping each source batch's expiry
   (`transfer_in`). A dispatched transfer can't be cancelled. *(Ruling 6: no partial receipt.)*

## 7. Migration (TEST database only)

`stock_transfers` (id uuid7, number unique `TRF-…`, from_branch_id, to_branch_id, status
`transfer_status` {requested, dispatched, received, cancelled}, note, requested_by, dispatched_by,
received_by, cancelled_by, matching `*_at` timestamptz, created_at, updated_at);
`stock_transfer_lines` (id, transfer_id → cascade, branch_product_id of the **sending** branch,
quantity int > 0); `movement_type` gains `transfer_out`, `transfer_in`; `inventory_movements` gains
nullable `transfer_id`; batches arriving by transfer keep the source expiry (a JSON of source batches
is stored on the line as `batches` so the receiver gets the same expiries).

Target: Neon branch `test` only (`.env.test.local`), via `prisma migrate deploy`.
Impact: new empty tables, two enum values, one nullable column. Nothing existing changes.
Rollback: drop the two tables, the column and the enum values (a down SQL is kept next to the
migration). Production: **not run** — waits for Bea + supervisor.

## 8. Rulings (Claude's calls)

1. Customers page: all-branch users only, using `users:read`/`users:update` (no new module, so no
   permission data change). Cost if wrong: branch managers can't see customers until a `customers`
   module is added.
2. Customers' "orders count / spend" show 0 until Orders is on the database.
3. Price history lives in `audit_logs`, no new table. Cost: history queries filter JSON columns; fine
   at this size.
4. Optimistic old-price check instead of row locks for prices. Cost: a 409 on a rare clash.
5. Receiving posts straight away; no approval step, no receipt photo (storage exists but not asked).
6. Transfers: no partial receipt and no "approved" step (request → dispatch → receive).
7. Expiry "today" uses Asia/Manila dates.
8. Purchasing (sidebar item under Catalog & Stock) is out of scope; it stays demo.
9. Sidebar `perm` keys for the three items change to the real module keys so links show for the
   right roles.

## 9. Left to the builder

Exact component split inside `_components/`, test file names, query limits beyond those above,
empty-state wording (plain, short).
