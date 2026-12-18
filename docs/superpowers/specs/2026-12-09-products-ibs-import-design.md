# Products from iBS POS (real database) — design

Date: 2026-12-09 · App: freshmart-production · Size: project (migration + import + screen)

> **Superseded 2026-12-15: webapp owns prices; import sets prices for new products only.** Bea decided the
> webapp is the main system and the iBS POS only prints receipts (staff retype price changes into iBS).
> The import no longer changes an existing branch price: a different iBS price shows as an info note
> ("iBS price ₱X differs from the webapp"), and ₱0 in iBS no longer switches a product offline. Prices
> are edited in Price Lists. See `2026-12-15-customers-pricing-inventory-design.md` §5.

## Why
Jovanne's Meat Shop already runs **iBS POS** (BIR-registered). The company decided: **the POS issues
receipts, the website takes orders.** Their real product list (88 items, codes, prices, units, tax)
already lives in iBS and staff keep it current there every day. So the website must not ask staff to
retype products; it copies them from iBS. Bea (Dec 9): "set up the real product list first", one price
everywhere, iBS is the boss (option 1 approved), nothing written back to iBS.

Today `/internal/catalog/products` and `/internal/catalog/import` are browser demos (localStorage). The
`products`, `branch_products`, `product_images`, `product_categories` and `product_cut_options` tables
exist and are empty.

## Goals
- Staff upload an **iBS item export (CSV)**, see a **preview** of what will change, then confirm.
- The import creates/updates products by **iBS item code**, never deletes, never writes to iBS.
- A real **Products** screen: list, search, filter, and edit the **website-only** fields; iBS fields
  are shown read-only with a "From iBS" label.
- Every imported product starts **offline**; staff switch on the ones to sell online.

## Non-goals
- **Writing to iBS** in any form (BIR-registered system; no developer access).
- **Stock** from iBS. Their `QtyOnHand` values are not trustworthy (negatives, GROCERY 72,814,
  BUO 21,215 kg). Stock is the Inventory module's job.
- **Automatic / scheduled sync** (needs a program at the shop; later). This round is a manual upload.
- Per-branch prices, the Pricing page, the customer app reading real products, orders, receipts
  (the iBS receipt number on an order is an Orders-module field later).
- A tax column. All items but one are `NV`; the code is stored as text (below) for later.
- Creating products on the website without iBS.

## Approaches
**Who owns products** (decided with Bea):
1. **iBS owns them; website copies one way (picked).** Fits BIR (prices and tax come only from the
   registered POS) and the company's POS-for-receipts decision.
2. One-time copy, then the website owns them: double entry, prices drift. Dropped.
3. Two-way sync: risky writes into a BIR-registered POS with no developer access. Dropped.

**How the data gets in** *(Claude's call)*:
1. **CSV upload on an Import screen (picked).** Staff export `SELECT * FROM mydinein.inv_refitem` in
   SQLyog with column names and upload it. No network path to the shop needed; same parser can later
   take the same rows from a shop-side program.
2. The website connects to the iBS MySQL: the cloud can't reach a database on a shop PC. Dropped.
3. A developer script run locally: needs a developer every time prices change. Dropped.

## The iBS source (what we know)
- Database `mydinein` (iBS dine-in edition), table `inv_refitem`, one store (location "Kitchen 1").
- Columns used: `xCode` (item code, key), `Xname` (POS name), `Class` (category), `FPrice` (current
  selling price — checked against the latest `inv_refitemsrp` row: no differences), `PUOM_ID`
  (`Kilo` / `PC`), `Tax` (`NV`, once `VI`), `active` (`True`/`False`), `withSC` (senior/PWD discount
  allowed, `True`/`False`), `barcode` (mostly empty), `Reorder`.
- Ignored: stock and cost columns, `Location`, `OrderSlip`, `subClass`, `Department`, dine-in flags.
- Known data: classes MANOK, PORK, BEEF, FROZEN, JMS PRODUCT, RICE, DOGFOOD, CHORIZO, FROZEN JOWL,
  BBQ, LAMAS, GROCERY. LAMAS / GROCERY / BBQ are ₱1 catch-all keys. One near-duplicate
  ("KRUNCHY CHICKEN POPPERS 450g" as `KCP` and as `Item-00085`). Names are upper case, Bisaya, some
  typos.
- **Real export checked** (Bea's SQLyog CSV export of `SELECT * FROM mydinein.inv_refitem`, 88 rows):
  **tab-separated**, header row with exact names (`xCode`, `Xname`, `Class`, `FPrice`, `PUOM_ID`,
  `Tax`, `active`, `withSC`, `barcode`, `Reorder`), plain ASCII, no BOM, no quoting, no thousands
  separators, booleans `True`/`False`, empty = `\N` or blank, Windows line endings.
  The parser still accepts: comma separation with standard CSV quoting, a UTF-8 BOM, `1`/`0`
  booleans, and Windows-1252 text (decoded if the bytes aren't valid UTF-8). Header names matched
  case-insensitively. *(Claude's call.)*
- **Test fixture:** a trimmed copy of that export (about 12 representative rows: Kilo and PC items, a
  ₱1 catch-all, `VI` tax, `withSC` True, `active` False added by hand, the KCP near-duplicate) goes in
  `tests/fixtures/ibs-items.tsv`. The `CreateBy`/`ModiBy` staff initials are blanked.

## Decided

### Field mapping (iBS → website)
| iBS | Website | Notes |
|---|---|---|
| `xCode` | `products.sku` | Unique match key. Trimmed; case kept. |
| `Xname` | `products.pos_name` (new) | Always overwritten on import. |
| `Class` | category via the class map | See "Class map". |
| `PUOM_ID` = `Kilo` | `unit = kg`, `sold_by_weight = true` | |
| `PUOM_ID` = `PC` | `unit = piece`, `sold_by_weight = false` | Any other unit → row error, skipped. |
| `FPrice` | `branch_products.price_cents` for **every active branch** | Pesos × 100, rounded. |
| `Tax` | `products.pos_tax_code` (new, text) | Stored only. |
| `active` | `products.is_active` | `False` → inactive (hidden everywhere). |
| `withSC` | `products.special_discount_eligible` | |
| `barcode` | `products.barcode` | Empty → null. |
| `Reorder` | `branch_products.reorder_point` | Rounded down; set only when the row is created. |

`products.name` becomes the **display name** customers see. On first import it is set from the POS
name in title case ("RIBS PORK" → "Ribs Pork"); after that the import never changes it.

### Website-only fields (never touched by import)
Display name, description, size, photos, cut options, weight choices / minimum weight / estimated
weight, storage type, online on/off per branch.

### Class map
- New table `pos_class_maps (pos_class text PK, category_id → categories ON DELETE SET NULL,
  storage storage_type, skip boolean)`.
- In the preview, every iBS class not yet mapped must be mapped before confirming: pick a
  **category (top-level or sub)** and a **storage type** (fresh / frozen / shelf), or tick **Don't
  import** (for LAMAS, GROCERY, BBQ…). Saved for the next import.
- The product's `product_categories` link and `storage` are set from the map **on create only**;
  later imports don't move a product staff re-categorised. *(Claude's call.)*
- A mapped category later deleted → map's category becomes null → that class must be re-mapped on
  the next import.

### Import rules
- **Preview first, nothing saved.** It lists: new items, changed items (field by field: name, price,
  unit, active, discount flag, tax), unchanged count, skipped (class marked Don't import), and row
  errors (missing code, duplicate code in the file, unknown unit, price not a number).
- **Warnings (still importable):** price ≤ ₱1; a website product whose code is no longer in the file
  ("Not in this iBS export" — left as is, not deactivated) *(Claude's call)*.
- **Confirm** applies everything in one transaction. The preview carries a hash of the file; confirm
  re-parses the uploaded file and refuses if it differs from what was previewed.
- New products: `created_by` = the importer; `is_active` from iBS; a `branch_products` row per active
  branch with `is_available = false` (offline).
- Existing products: update the iBS-owned fields; update `price_cents` on every branch row; create
  missing branch rows (branch added since) as offline.
- Unit change on an existing product (Kilo ↔ PC): applied, with the weight fields cleared and a
  preview warning. *(Claude's call.)*
- Plan limit: if new items would push past the tenant's `products` limit (120), the confirm is
  refused with how many fit. *(Uses the existing limit; Claude's call.)*
- Each import is recorded: new table `pos_imports (id, file_name, file_hash, created, updated,
  skipped, errors, imported_by, imported_at)`, shown as "Last import: date · by Role · Name".
- File limits: CSV only, up to 2 MB, up to 5,000 rows.

### Online on/off
- `branch_products.is_available`. With one branch the screen shows one switch; with more, one per
  branch. *(Claude's call.)*
- Can't go online if: the product is inactive in iBS, price is ₱0, or it has no category. Error
  explains which.
- **A re-import that breaks those rules switches the product offline** (price now ₱0, or inactive in
  iBS) on every branch, in the same transaction, and the preview lists them under "Will go offline".
  A price drop to ₱1 (above ₱0) is only a warning. *(Claude's call, after the builder check.)*

### Settled after the builder check *(Claude's calls)*
- The 120-product plan limit counts every product row, including ones inactive in iBS.
- Class mappings save when staff save them in the preview, even if the import isn't confirmed.
- Near-duplicates (`KCP` and `Item-00085`, both "Krunchy Chicken Poppers 450g") are separate codes
  and both import; staff leave one offline.
- The import sets `updated_by_id` to the importing user on every product it changes.
- The migration runs on the Neon `test` branch first, then production after Bea's yes.

### Products screen (`/internal/catalog/products`, demo replaced)
```
[Products] [Categories] [Cuts & prep options]
88 PRODUCTS · Last import 9 Dec, 3:10 pm by Admin · Zarie     [Import from iBS]
Search [__________]  Category [All ▾]  [All | Online | Offline | Inactive in iBS]
┌──────────────────────────────────────────────┐ ┌ Editor ─────────────────────┐
│ ▢ Ribs Pork        Item-00143  ₱290/kg  Off  │ │ From iBS (read only)        │
│ ▢ Tocino JMS       Item-00063  ₱70/pc   On   │ │  Code Item-00143 · RIBS PORK│
│ ▢ Lamas            Item-00017  ₱1/pc  Inact. │ │  ₱290 per kg · Tax NV · SC ✓│
│ …                                            │ │ Display name  [Ribs Pork  ] │
└──────────────────────────────────────────────┘ │ Description, size, photos   │
                                                 │ Category, storage           │
                                                 │ Weight choices, min weight  │
                                                 │ Cut options (from Cuts)     │
                                                 │ Online [ ]                  │
                                                 │ Cancel  Save                │
                                                 └─────────────────────────────┘
```
- Row: display name, code, price per unit, online badge, "Inactive in iBS" badge, no-photo hint.
- Photos: up to 4 per product, same upload and checks as category photos
  (`uploadCatalogPhoto('products', …)`, 4 MB, jpeg/png/webp), first = main.
- Weight fields only for sold-by-weight products: weight choices in grams (e.g. 500, 1000), minimum
  weight in grams. Estimated weight per piece only for piece products that are priced per kg — not
  possible from iBS today, so hidden. *(Claude's call.)*
- Cut options: any active cut offered on the product's top-level category.
- Same layout pattern as Categories / Cuts (list + editor, theme tokens).

### Import screen (`/internal/catalog/import`, demo replaced)
Step 1 instructions (the SQLyog query and "tick column names"), file picker → Step 2 preview with the
class-map table and the change list → Confirm → result summary.

### Database changes (one migration, explained to Bea before running; test branch then production)
- `products`: add `pos_name text NOT NULL`, `pos_tax_code text NULL`, `updated_by_id` (FK users, SET
  NULL), `last_imported_at timestamptz NULL`. Guard: table must be empty (it is), so `pos_name` needs no
  backfill.
- New `pos_class_maps`, `pos_imports` (above).
- Rollback at the top of the migration.

### Permissions (Bea: "both branch and admin" can switch products online)
- Reuse existing modules; no new modules or seed changes.
- **Import and website fields:** `products` (import needs create + update). *(Claude's call.)*
- **Online switch:** `branch_products:update`.
  - A role with **all-branches** scope (Admin) switches any branch.
  - A role with **own-branch** scope (Branch Manager) switches **only its own branch**; any other
    branch id → 403. Checked in the service, not only hidden in the screen.
- **Who can open the Products screen:** `products:read` **or** `branch_products:read`.
  - With only `branch_products` (Branch Manager today): the list is read-only for product details
    (no editor, no Import button), shows only the user's own branch's price and online switch, and
    the switch is enabled if they hold `branch_products:update`.
  - With `products`: the full screen above.
- The page and every API route check permissions themselves (layout guards don't stop page data).

## API
- `POST /api/admin/products/import/preview` (multipart CSV) → preview + `fileHash`.
- `PUT /api/admin/pos-class-maps` → save class mappings.
- `POST /api/admin/products/import/confirm` (multipart CSV + `fileHash`) → result counts.
- `GET /api/admin/products`, `PATCH /api/admin/products/[id]` (website fields only; iBS fields
  rejected), photo routes like categories, `PATCH /api/admin/products/[id]/branches/[branchId]`
  (online switch).

## Edge cases to test
- Header row missing ("tick column names") → clear error.
- Tab- and comma-separated files; quoted names with commas; `\N`.
- Same code twice in the file → both rows rejected.
- Unknown unit ("Box") → row error.
- Price `0`, `1.00`, `250.505`.
- Re-import with a changed price and name → only POS fields change; display name and photos stay.
- Class newly marked Don't import after items were created → existing products untouched, listed as
  skipped.
- A second branch added after import → next import creates its offline rows.
- Confirm with a different file than previewed → refused.
- Branch Manager switches their own branch → allowed; another branch → 403; editing a display name
  or importing → 403.
- Going online with price ₱0 / inactive / no category → refused.

## Left to the builder
- File and component names; CSV parsing library or hand-written parser.
- Exact toast and empty-state wording; preview layout details.
- Title-case rules for odd names ("DD 10KG", "TJ").
