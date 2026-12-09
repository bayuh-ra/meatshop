# Cuts & prep options (real database) — design

Date: 2026-12-09 · App: freshmart-production · Size: project (migration + new link table + screen)

## Why
Admin side is moving to the database, master data first (Bea, Dec 8). Suppliers and Categories
are done. Cuts & prep options ("Sliced", "Ground", "For adobo") are next: products will list
which cuts a shopper may pick, and orders record the cut chosen. Today
`/internal/catalog/cuts` is a demo that saves to the browser (localStorage). The `cut_options`
table exists in the database but is empty and nothing writes to it.

## Goals
- Admin can **list, add, edit, turn off and delete** cut options, saved in the database.
- Fields (Bea: "the demo fields plus code and created by"):
  - **Name** (required)
  - **Picker instructions** (optional; shown to pickers next to the cut on the pick list)
  - **Price add-on**: type **Free / Per kg / Per piece**, and an **amount** in pesos
  - **Extra prep minutes** (added to the order's prep target when a line uses the cut)
  - **Offered on**: one or more top-level categories
  - **Active** ("offered to shoppers")
  - **Code** (auto, `0001`)
  - **Date created, created by, date modified, modified by**, each shown as "Role · Name"
    (`lib/actor-label.ts`). *(Modified is Claude's call, to match Categories and Suppliers.)*

## Non-goals
- **Ticking cuts on products** (`product_cut_options`). That belongs to the Products module; the
  `products` table is empty today.
- Customer app, pick list, order pricing and prep-time logic reading the real cuts. They keep
  reading the demo store until their own step.
- Description, photo, sort order (not in Bea's list).
- Import / export.

## Approaches
1. **Link table for "offered on", demo layout rebuilt with theme tokens (picked, Bea: "Yes,
   write the design").** Same layers as Categories (`schema/` → API route → `services/` →
   `prisma/helper/` → hooks → screen).
2. A list of category ids stored on the cut (`uuid[]` column): fewer tables, but nothing stops it
   pointing at a deleted category and the database cannot clean it up. Dropped.
3. Suppliers-style table + add/edit dialog: Bea preferred the demo's layout for Categories, so
   the same look is used here. Dropped.

## Decided
- **Code:** plain `0001`, `0002`, … (Bea approved `0001` in the proposal). Same mechanism as
  Categories: sequence `cut_option_code_seq`, function `next_cut_option_code()` =
  `lpad(n, greatest(4, length(n)), '0')`, column default. Unique, never edited, never reused.
- **Database changes** (one migration, production branch, explained to Bea before running):
  - `cut_options`: add `code` (unique, default `next_cut_option_code()`), `created_at`,
    `updated_at`, `created_by_id`, `updated_by_id` (FK → users, ON DELETE SET NULL);
    `is_active` default `true`. Guard: the table must be empty (it is today), so `code` can be
    NOT NULL without a backfill.
  - New table `cut_option_categories (cut_option_id, category_id)`, primary key on both,
    both FKs ON DELETE CASCADE.
  - Rollback written at the top of the migration.
- **Offered on:** top-level categories only (as in the demo). At least one required.
  Deleting a category drops it from every cut's list (cascade). A cut can then be offered
  nowhere; the list shows it as **"Not offered anywhere"** and the editor asks for a category
  on the next save. *(Claude's call.)*
- **Price:**
  - Stored in the existing `fee_cents` (integer) and `fee_type` enum (`free`, `per_kg`,
    `per_piece`).
  - Free → amount 0, amount box disabled.
  - Per kg / Per piece → amount required, above ₱0, at most ₱10,000, up to 2 decimals.
    *(Limits are Claude's call.)*
- **Extra prep minutes:** whole number 0–240, default 0. *(Range is Claude's call.)*
- **Picker instructions:** optional, up to 300 characters. *(Claude's call.)*
- **Name:** required, up to 60 characters, unique ignoring case. Checked in the service under an
  advisory lock (`pg_advisory_xact_lock(hashtext('cut_options'))`) so two saves can't both pass.
  Duplicate → 409 "A cut named Sliced already exists".
- **Active:** new cuts start active. Off = not offered to shoppers.
- **Delete:** a real delete, **blocked (409 `IN_USE`)** when any order line used the cut
  ("Used on 3 orders. Turn it off instead."), because past orders must keep their cut.
  `product_cut_options` links are removed with it (cascade; none exist yet).
  *(Claude's call, in the proposal Bea approved.)*
- **Permission:** reuse the existing **`products`** module (read / create / update / delete).
  Cuts are part of the product catalog; no new module or seed change. *(Claude's call. Cost:
  you can't give someone cuts without products.)*
- **List order:** by code. *(Claude's call.)*

### Settled after the builder check *(all Claude's calls)*
- **A category with cuts can't become a subcategory.** `updateCategory` refuses the parent change
  with a field error "Cuts are offered on it. Untick it in Cuts first." This keeps "offered on =
  top-level only" true. The check runs inside the category update's transaction.
- **Hidden categories:** the editor lists every top-level category; hidden ones (show in customer
  app off) carry a "Hidden" label and can still be ticked. A cut offered only on hidden categories
  still counts as offered. Filter pills include hidden categories that have cuts.
- **Delete check:** "used" means any `order_items.cut_option_id` equals the cut. The count and the
  delete run in one transaction that first locks the cut row (`SELECT … FOR UPDATE`).
  `order_items.cut_option_id` is ON DELETE SET NULL, and order lines keep `cut_name` /
  `cut_fee_cents` snapshots, so even a race loses only the link, not the history.
- **Migration guard:** like Categories, a `DO $$ … RAISE EXCEPTION` stops the migration if
  `cut_options` has rows. It is written, explained to Bea, and run on the production branch only
  after her yes, then checked with `prisma migrate diff` (drift 0).
- **Name uniqueness:** service check under the advisory lock only, no `lower(name)` index (same as
  Categories; an expression index would show as drift in Prisma).
- **Price changes affect future orders only.** Order lines snapshot the cut's name and fee. How the
  fee is charged (per kg × weight, per piece × quantity) stays as the demo's `cutCharge()` and is
  wired to real orders in the Orders step.

## Screen (demo layout, theme tokens, like Categories)
```
[Products] [Categories] [Cuts & prep options]
N CUT OPTIONS                                  [+ New cut option]
CUTS & PREP OPTIONS
┌ Cut & prep options ─────────────────────┐  ┌ Editor ───────────────────┐
│ (All 6) (Pork 4) (Chicken 2) …          │  │ CUT OPTION · 0003         │
│ ─────────────────────────────────────── │  │ Sliced                    │
│ Sliced        Pork, Beef   + ₱20/kg   ▸ │  │ Name                      │
│ Ground        Pork         Free       ▸ │  │ Picker instructions       │
│ For adobo     Pork         + ₱10/pc  Off│  │ Price: [Free|Per kg|Per pc] ₱__ │
│ …                                       │  │ Extra prep time: __ min   │
└─────────────────────────────────────────┘  │ Offered on: [Pork][Beef]… │
                                             │ Offered to shoppers  [✓]  │
                                             │ Created … by Role · Name  │
                                             │ Delete      Cancel  Save  │
                                             └───────────────────────────┘
```
- **Filter pills:** "All", then each top-level category that has at least one cut, with counts.
- **List row:** name, the categories it's offered on, the price ("Free", "+ ₱20/kg",
  "+ ₱10/pc"), extra minutes when above 0, an "Off" badge when inactive, "Not offered anywhere"
  when it has no categories.
- **"New cut option"** opens an empty editor. If a category pill is selected, that category is
  pre-ticked.
- The editor sits under the list on phones and tablets and scrolls into view when a row is
  picked (as in Categories).

## API
- `GET /api/admin/cuts` (`products:read`): all cuts with their category ids and names.
- `POST /api/admin/cuts` (`products:create`): returns `{ id, code }`.
- `PATCH /api/admin/cuts/[id]` (`products:update`): partial update. Sending `categoryIds`
  replaces the whole list.
- `DELETE /api/admin/cuts/[id]` (`products:delete`): 409 `IN_USE` when used on orders.
- Errors use the existing `withApi` envelope; field errors map back onto the form.

## Edge cases to test
- A duplicate name differing only in case.
- Per kg with amount 0 or empty → "Enter the add-on amount, or choose Free".
- Switching from Per kg to Free stores 0.
- No categories ticked → "Offer it on at least one category".
- A category id that is a subcategory or doesn't exist → field error.
- Deleting a cut used on an order → blocked; one never used → deleted.
- A category deleted while cuts point at it.
- Amounts like 12.5 and 12.505 (the second is rejected).

## Left to the builder
- File names inside `app/internal/catalog/cuts/_components/`.
- Exact wording of toasts and empty states.
- Whether the amount box shows the peso sign inside or outside.
