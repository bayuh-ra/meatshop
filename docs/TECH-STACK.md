# Tech Stack — Meat Shop Delivery & Ordering Platform (Production)

**Client:** JC Cusilit · **Built by:** LAP I.T. Solutions Inc.
**Version:** 2 — 2026-12-02. Rewritten after the supervisor's review (`juvans-claude-code-prompt.md`).
**Status:** For approval by the supervisor / project lead.
**Companion document:** Meat Shop Database ERD, version 2 (2026-12-02): 61 tables, 35 enums.
**Labels used here:** **Required** = from the supervisor's review. **Proposed** = the developer's choice, open to change. **Kept** = carried over from the approved demo or the client proposal (2026-11-20).

---

## 1. Summary

| Layer | Choice | Label |
|---|---|---|
| Language | TypeScript 5 | Kept |
| Web framework | Next.js 16 (App Router) + React 19 | Kept |
| Hosting and domain | Hostinger (managed Node.js web app hosting) | Required |
| Database | PostgreSQL on Neon | Required |
| ORM and schema | Prisma ORM (schema, migrations, client) | Required |
| Validation | Zod, for ALL data: API inputs, forms, env vars | Required |
| Forms | React Hook Form + `zodResolver` (@hookform/resolvers), same Zod schema on client and server | Required |
| Email templates | React Email | Required |
| Email sending | Resend (alternative: Hostinger mailbox SMTP through Nodemailer) | Proposed |
| Login | Username + password only (staff and customers), through Better Auth with the Prisma adapter and its `username` plugin. Email is only for verification and password reset | Required (method) / Proposed (library) |
| Password hashing | Argon2id (`@node-rs/argon2`) | Required (bcrypt or argon2) |
| Authorization | Own tables: Module, Action, Permission, Role, RolePermission + one `can()` helper | Required |
| File storage | S3-compatible object storage: Cloudflare R2 | Required (object storage) / Proposed (R2) |
| Payments | PayMongo Payment Intents + webhooks; customer wallet; cash on delivery | Required |
| Maps | Leaflet + OpenStreetMap (already in the project) | Required (use existing) |
| Philippine addresses | PSGC data seeded into the database | Required |
| Data fetching | TanStack Query 5 (auto-refresh for live order screens) | Kept |
| UI | Tailwind CSS 4, shadcn/ui (Radix), lucide-react, sonner, Recharts | Kept |
| Push notifications | Web Push (VAPID) with the `web-push` package | Kept (in client proposal) |
| Tests | Vitest (unit), Playwright (auth and permission checks) | Proposed |

There are no iOS or Android apps. The storefront, staff screens and rider portal are phone-friendly websites.

---

## 2. What changed from version 1

| Area | Version 1 (2026-11-26) | Version 2 (now) |
|---|---|---|
| Hosting | Cloudflare Workers (OpenNext) | Hostinger managed Node.js |
| Database | Cloudflare D1 (SQLite) | PostgreSQL on Neon |
| ORM | Drizzle | Prisma |
| Files | Cloudflare R2 | Object storage, still proposed as R2 (Hostinger has no object storage) |
| Login | Username + password and Google | **Username + password only** (changed back from email on 2026-12-09). Google sign-in **disabled** (code kept, `GOOGLE_SIGNIN_ENABLED=false`) |
| Authorization | Role with a list of permission strings | Module + Action + Permission + Role + RolePermission tables |
| Branches | One branch, one price per product | Item master (`products`) + per-branch `branch_products` with price, stock and availability |
| Branch location | `city` column on branch | Removed. Location comes from a linked `addresses` row |
| Categories | One category per product, one sub-level | Unlimited nesting, many categories per product |
| Discounts | None in Phase 1 | Multiple per-branch-product discounts, stackable or exclusive |
| Senior Citizen / PWD | None | Configurable special discount with caps and usage tracking |
| Inventory | One stock number per product | Batches with expiry dates; expired stock is not sellable |
| Refunds | Off (done by hand in PayMongo) | **Refunds go to the customer wallet** (store credit) |
| Customer wallet | None | Wallet + append-only ledger; can pay orders, cannot cash out |
| Addresses | Free text + map pin | PSGC cascading dropdowns + 4-digit postal code + map pin |
| Sales invoice | Not built | Code kept, switched OFF with `SALES_INVOICE_ENABLED=false` |
| Theme | Fixed brand colors | Super admin edits colors and logo; default is a light design |
| Support | Branch phone number | Email help desk (support form → email) |

---

## 3. User levels

| Level | Who | Can see | Account created by |
|---|---|---|---|
| Super admin | LAP I.T. Solutions | Everything, including platform settings and the **theme** | Seeded from env vars |
| Admin | Client owner / head office | All branches: item master, every branch's listings, inventory, discounts, orders. **No theme** | Super admin |
| Branch staff | Branch manager, order desk, butcher, cashier, rider | **Own branch only**, and only what their role allows | Super admin or admin |
| Customer | Shoppers | Storefront and **their own data only** | Self-registration |

- `users.user_type` stores the level: `super_admin`, `admin`, `branch_staff`, `customer`.
- Internal users have a `role_id`. Branch staff also have a `branch_id`.
- Riders are branch staff with the **Rider** role, plus a `riders` profile row (vehicle, plate, live position).

---

## 4. Phase 0 — Authentication (hard gate)

**No other feature starts until Phase 0 is working, tested and approved by the supervisor.**

| Rule | How |
|---|---|
| Username + password only | Better Auth `username` plugin; `/sign-in/email` is switched off. Username: 4–20 characters, lowercase letters, numbers, `.` and `_`, starting with a letter; unique (stored lowercase). Email stays required for verification and password reset. **No** social providers. Existing Google sign-in code **kept but disabled** with `GOOGLE_SIGNIN_ENABLED=false` |
| Customer self-registration | Email, password, first name, last name, mobile number. **No address at registration** |
| PH mobile format | Zod: `09XXXXXXXXX` or `+639XXXXXXXXX`. Stored normalized as `+639XXXXXXXXX` |
| Internal users | No public sign-up. A higher-level admin creates the account and assigns the role (and branch for branch staff) |
| Password hashing | Argon2id through Better Auth's custom `password.hash` / `password.verify` hooks |
| Sessions | Stored in the `sessions` table; sent as a secure, `httpOnly`, `SameSite=Lax` cookie |
| Session expiry | Proposed: 7 days, refreshed after 1 day of use. Logout deletes the session row |
| Forgot password | Email with a single-use token stored in `verifications`, deleted after use, expires in 1 hour (proposed) |
| Rate limiting | Login and password-reset requests limited per IP and per email; counters in the `rate_limits` table (works across server restarts) |
| Forms | Every auth form uses React Hook Form + Zod |
| Email verification | **Not added.** Ask the supervisor before adding it |
| Seed account | One super admin from `SUPER_ADMIN_EMAIL` and `SUPER_ADMIN_PASSWORD` |

---

## 5. Phase 0 — Authorization

### 5.1 Tables

| Table | Holds |
|---|---|
| `modules` | Protected areas (seed list below) |
| `actions` | Admin-managed list. Seeded with `create`, `read`, `update`, `delete`. Admins can add more from the admin UI with no schema change |
| `permissions` | One row per module + action pair, unique on (`module_id`, `action_id`) |
| `roles` | Named roles with a scope: `platform`, `all_branches` or `own_branch` |
| `role_permissions` | Which permissions each role has |

Admin screens (React Hook Form + Zod) manage actions, permissions and roles.

### 5.2 Seeded modules

`products`, `branch_products`, `discounts`, `special_discounts`, `categories`, `inventory`, `orders`, `refunds`, `wallet`, `branches`, `users`, `roles`, `settings`, `theme`.

Proposed additions for client-proposal features: `riders`, `delivery_zones`, `reports`, `support`, `audit_logs`.

### 5.3 Enforcement

1. **One server helper:** `can(user, "orders", "update")`. It returns true when the user's role has that module + action permission.
2. **Branch scope:** `scopeBranch(user, branchId)`. Branch staff pass only for their own `branch_id`. Admin and super admin pass for every branch.
3. **Route protection:** Next.js 16 `proxy.ts` (previously `middleware.ts`) blocks admin routes for customers and signed-out users.
4. Every API route and server action calls `can()` **again**. Hiding a button in the UI is never the protection.
5. **Every database query for branch data filters by branch** for branch staff.
6. **Customers can never reach** `/admin` **pages or admin APIs.** Tested with direct URL and API requests.

### 5.4 Actions the code checks per module

A new action added in the database only does something where the code checks for it.

| Module | create | read | update | delete |
|---|---|---|---|---|
| products (item master) | Add product | View | Edit shared details, images, categories | Archive product |
| branch_products | Add product to branches | View branch listings | Price, availability | Remove from branch |
| discounts | Create discount | View list and status | Edit, deactivate | Not used (deactivate instead) |
| special_discounts | Add program | View programs; view applications with **masked** ID | Edit program values; approve or reject applications; view **full** ID number and photo | Not used |
| categories | Create | View tree | Edit, move | Delete (only when empty) |
| inventory | Receive stock, add batch | View stock and batches | Adjust, count, write off expired | Not used (ledger is append-only) |
| orders | Staff-created order (only if walk-in is switched on) | View | Confirm, reject, weigh, prepare, assign rider, change status | Not used (orders are cancelled, never deleted) |
| refunds | Issue full or partial refund to wallet | View refunds | Not used | Not used |
| wallet | Not used | View wallets and ledgers | Manual adjustment with a required reason | Not used (ledger is append-only) |
| branches | Create branch | View | Edit | Close branch |
| users | Create internal user | View | Edit, suspend, reset password | Deactivate |
| roles | Create role, action, permission | View | Edit role permissions | Delete unused role |
| settings | Not used | View | Edit | Not used |
| theme | Not used | View | Edit colors, logo | Not used |

### 5.5 Default roles (seeded)

| Role | Scope | Permissions |
|---|---|---|
| Super Admin | platform | Every module and action |
| Admin | all_branches | Every module and action **except** `theme` |
| Branch Manager | own_branch | branch_products C/R/U/D, inventory C/R/U, orders R/U, refunds C/R, discounts C/R/U, special_discounts R/U, wallet R, users R, reports R |
| Order Desk | own_branch | orders R/U, inventory R, branch_products R |
| Butcher / Packer | own_branch | orders R/U (preparation and weights only) |
| Rider | own_branch | orders R/U (own assigned deliveries only) |

### 5.6 Phase 0 definition of done

1. Customers can register, log in, log out and reset their password.
2. Admins can create internal users, actions and roles, and assign permissions.
3. A customer cannot open any admin page or API (checked with direct URL and API requests).
4. A staff user cannot do actions their role does not allow, or see another branch's data.
5. Tests written where possible, plus a manual test checklist. **Then stop and wait for approval.**

---

## 6. Database — PostgreSQL on Neon + Prisma

### 6.1 Connection

| Item | Setting |
|---|---|
| `DATABASE_URL` | Neon **pooled** connection string (host ends in `-pooler`), used by the app |
| `DIRECT_URL` | Neon direct (unpooled) connection string, used only by `prisma migrate` |
| Prisma Client | One shared instance per server process (no new client per request) |
| Region | Proposed: AWS Asia Pacific (Singapore), the closest Neon region to the Philippines |
| Cold starts | Neon scales compute to zero after 5 minutes idle; the first query after that is slower. Keep scale-to-zero on while building; consider turning it off for production during store hours |

### 6.2 Conventions

| Item | Rule |
|---|---|
| IDs | `uuid` primary keys (Better Auth configured to generate UUIDs) |
| Money | Integer **centavos** (`*_cents`), never float. ₱1,250.50 = 125050 |
| Percentages | `numeric(5,2)` (for example 5.00) |
| Weight | Integer **grams** (`*_g`). 1.25 kg = 1250 |
| Stock quantity | Integer in base units: grams for weighed products, pieces or packs otherwise |
| Times | `timestamp with time zone`; shown in Asia/Manila |
| Fixed lists | PostgreSQL enums (listed in the ERD document) |
| Table names | snake_case plural, mapped from Prisma models with `@@map` |
| Append-only tables | `inventory_movements`, `wallet_transactions`, `order_events`, `audit_logs`, `special_discount_program_history`: never updated or deleted |

### 6.3 Indexes (also covers the reliability review)

Every foreign key gets an index. In addition:

- `branch_products (branch_id, is_available)`, unique (`product_id`, `branch_id`)
- `product_categories (category_id)`, `categories (parent_id)`
- `inventory_batches (branch_product_id, expiry_date)`
- `orders (branch_id, status, placed_at)`, `orders (customer_id, placed_at)`, unique `orders (idempotency_key)`
- `discounts (branch_product_id, is_active, starts_at, ends_at)`
- `wallet_transactions (wallet_id, created_at)`, unique `wallet_transactions (reference_key)`
- `psgc_provinces (region_code)`, `psgc_cities (province_code)`, `psgc_cities (region_code)`, `psgc_barangays (city_code)`

### 6.4 Transactions and locking

- Orders, discount usage counts, Senior/PWD usage and wallet changes are written in **one database transaction** (`prisma.$transaction`).
- Wallet rows are locked with `SELECT … FOR UPDATE` before the balance changes.
- Every money-moving write carries a unique key (order idempotency key, refund key, payment intent ID), so a retry never applies twice.

### 6.5 Migrations

1. `prisma migrate dev` locally; `prisma migrate deploy` for staging, then production.
2. Any migration that **drops or renames** columns or tables, or **moves data** (for example dropping `branches.city` or moving price and stock into `branch_products`), is shown to the supervisor first, with a data-migration plan.
3. **Never run a destructive migration against the Neon production database.**
4. Neon branches give a copy of production data for testing a migration first.

### 6.6 Backups

Neon point-in-time restore (the restore window depends on the Neon plan; check before go-live), plus a scheduled `pg_dump` to object storage (proposed: nightly).

---

## 7. Validation and forms

| Rule | How |
|---|---|
| One schema, two places | Every Zod schema lives in `schema/` and is imported by both the client form and the server route or action |
| API inputs | Every route handler and server action parses its input with Zod before using it |
| Env vars | `lib/env.ts` parses `process.env` with Zod at startup; the app refuses to start on a missing or bad value |
| Forms | React Hook Form + `zodResolver` on every form; field-level errors; submit button disabled while a request runs |
| Never trust the client | Prices, discounts, totals and wallet amounts are always recalculated on the server |

Key validation rules:

| Field | Rule |
|---|---|
| Mobile number | `09` + 9 digits, or `+639` + 9 digits; normalized to `+639XXXXXXXXX` |
| Postal code | Exactly 4 digits |
| Map pin | Latitude and longitude required, inside the Philippines |
| Percentage discount | Greater than 0 and at most 100 |
| Fixed discount | Greater than 0 and not more than the branch price |
| Discount dates | `ends_at` after `starts_at` |
| Category parent | Cannot be itself or one of its own descendants |

---

## 8. Business rules

### 8.1 Branches

- `branches.city` **is removed.** Existing city data is moved into the branch's `addresses` row before the column is dropped.
- Branches hold **no address columns**. `branches.address_id` links to one `addresses` row (unique, so each branch has its own address).
- Customer addresses have `addresses.customer_id` set; branch addresses leave it empty.

### 8.2 Item master and per-branch listings

| Table | Holds | Edited by |
|---|---|---|
| `products` (item master) | Name, description, SKU (unique), unit, images, categories, Senior/PWD eligibility, meat details (sold by weight, storage, cuts) | Admin / super admin (or a role with `products.update`) |
| `branch_products` | Per branch: **price**, **availability**, reorder point. **Stock** comes from its inventory batches | Branch staff for their own branch, as permitted |

- One `branch_products` row per product per branch, unique on (`product_id`, `branch_id`).
- **Visibility:** a branch storefront lists only products with an **available** `branch_products` row for that branch.
- Listed products with no sellable stock show an **"Out of stock"** label; they are not hidden.
- Admin "Add to branches": pick one or more branches and set each branch's price.
- Admin overview: each product's price, stock and availability across all branches.

### 8.3 Categories

- `categories.parent_id` references `categories.id` (nullable) for unlimited nesting.
- Products link to many categories through `product_categories` (unique on `product_id` + `category_id`).
- Admin: tree view to create, edit and move; multi-select category picker on the product form.
- Storefront: filtering by a parent also shows products in all its sub-categories (only products available in the current branch).
- Circular parents are blocked (checked in Zod and again in the server before saving).

### 8.4 Per-branch discounts

**Where:** one server function, `getApplicableDiscounts(branchProduct, quantity, customer, now)`, used by the storefront, cart and checkout. A second function, `priceLine(...)`, combines the results (see section 9).

A discount applies only when **all** are true:

1. `is_active` is true.
2. `now` is on or after `starts_at`, and before `ends_at` when set.
3. It belongs to the same branch product as the cart item (never another branch's discount).
4. The branch product is available and has non-expired stock.
5. Cart quantity is at least `min_quantity` when set.
6. `usage_limit` and `per_customer_limit` are not used up when set.

Combining:

1. **Stackable** discounts combine in `priority` order, each on the remaining price. On equal priority, percentage first, then fixed.
2. An **exclusive** (non-stackable) discount never combines. Compare each exclusive discount alone against all stackable discounts combined, and use whichever gives the **lowest** final price.
3. The final price never goes below ₱0. All math in centavos, rounded half-up to the centavo.

Admin:

- Create, edit and deactivate discounts per branch product (permission `discounts`).
- Live **preview** of the final price with all currently active discounts while creating or editing.
- Status list per product: **Active / Scheduled / Expired / Inactive / Limit reached**.

Storefront and checkout:

- Original price crossed out, final price, and the labels of the applied discounts.
- Discounts are recalculated at checkout. If anything changed since the item was added (expired, limit reached), the customer sees the updated total **before** paying.
- `discounts.used_count` increases in the same transaction that creates the order, tied to the order's idempotency key, so a retry never counts twice.
- Each applied discount is copied to `order_item_discounts` (name, type, value, amount deducted). Later discount edits never change past orders.

Future perk types (buy X get Y, bundle price) are not built; `discount_type` can be extended later. Ask the supervisor first.

### 8.5 Senior Citizen / PWD special discount

Configured in `special_discount_programs` (one row per program; admins can add more). Nothing is hard-coded.

| Setting | Default |
|---|---|
| Rate | 5% |
| Purchase cap per period | ₱2,500 |
| Period | Weekly (week start day configurable; default Monday) |
| Unused cap carries over | No |
| VAT exempt | No |
| Combinable with store promos | No |
| Active, effective from / to | Set per program |

- **Eligible items:** `products.special_discount_eligible` (basic necessity flag) and/or eligible categories in `special_discount_program_categories`.
- **Change history:** every config change is written to `special_discount_program_history` (who, when, old and new values). Changes apply to **new orders only**.

Customer eligibility:

1. In their profile, the customer applies: program, ID type, ID number, ID photo (uploaded to **private** object storage).
2. Status: **pending → approved or rejected (with reason)**, reviewed by an admin with `special_discounts.update`.
3. Only **approved** customers can use the discount.
4. **Sensitive data:** the ID number is encrypted at rest (AES-256-GCM, key in env). Lists show only the masked number (`****1234`, from `id_number_last4`). Full number and photo go only to the owner and permitted roles; photos are served by short-lived signed URLs.

At checkout:

1. "Apply Senior Citizen / PWD discount" toggle shows only when the customer is approved and the cart has eligible items.
2. For each eligible item, the rate applies to the **regular branch price**, only up to the customer's **remaining cap** for the current period.
3. **No double discount** when `combinable_with_promos` is false: compare the store-discount price (8.4) with the special-discount price and use the **lower**. Never both.
4. Usage per customer per period is tracked in `special_discount_usages` (unique on customer + program + period start), written in the order transaction, idempotently, through `special_discount_usage_entries`.
5. A cancelled or refunded order writes a reversing entry, so the cap is given back.
6. Recalculated on the server at checkout; client values are never trusted.

Records:

- `order_item_discounts` row with source `special_program`, program name, rate and amount.
- The order keeps the ID type and the **masked** ID number.
- Admin report: all Senior/PWD-discounted orders in a date range (date, order, customer, ID type, masked ID number, eligible amount, discount amount, branch), exportable to CSV.
- The order confirmation email shows the special discount.

### 8.6 Addresses (Philippine format + map pin)

One `addresses` table used by customers (many saved addresses, one default) and branches (one each).

| Field | Required |
|---|---|
| Region (code + name) | Yes |
| Province (code + name) | Yes, except regions with no provinces (for example NCR) |
| City / Municipality (code + name) | Yes |
| Barangay (code + name) | Yes |
| Postal / ZIP code | Yes, 4 digits |
| Street address (house/unit no., building, street) | Yes |
| Landmark / delivery instructions | No |
| Latitude and longitude (from the map pin) | Yes |

- **Cascading dropdowns** Region → Province → City/Municipality → Barangay built from **official PSGC data** (Philippine Statistics Authority), seeded into `psgc_regions`, `psgc_provinces`, `psgc_cities`, `psgc_barangays`. Served from our own database; **no live third-party API** at checkout.
- Barangays load only for the chosen city (about tens to hundreds of rows), never the full list of about 42,000.
- **Map pin:** Leaflet + OpenStreetMap (already in the project). Drag the marker or tap the map, plus "Use my current location" (browser Geolocation API).
- Nice to have: move the map to the chosen city or barangay. This needs a centroid dataset, because PSGC has no coordinates.
- **Orders keep a snapshot** of the delivery address, so editing or deleting an address never changes a past order.

### 8.7 Inventory (per branch, with expiry)

- Stock belongs to `branch_products`, tracked in **batches** (`inventory_batches`: quantity, expiry date, received date).
- **Available stock = sum of non-expired batches.** Expired stock is not sellable and does not count.
- Sales take stock from the **earliest-expiring batch first** (proposed).
- Every change is also written to the `inventory_movements` ledger (receiving, sale, refund restock, adjustment, wastage, expiry write-off, count correction).
- Statuses: **In stock, Low stock** (at or below the reorder point), **Out of stock, Expired**. In the inventory list, the **Expired** status, column and filter sit **immediately to the right of Out of stock**.
- Optional, ask first: a scheduled job that writes off expired batches automatically.
- Kept from the client proposal: product receiving (with the supplier's delivery receipt number), inventory adjustments, physical stock counts, low-stock alerts, CSV product import.

### 8.8 Orders and idempotency

- Every checkout request carries an **idempotency key** (generated by the browser per checkout attempt), stored in `orders.idempotency_key` with a unique constraint. A retried or double-submitted request returns the original order and never charges twice.
- Orders store a **snapshot of the delivery address**, item names, SKUs, unit prices, every applied discount and the masked Senior/PWD ID.
- Order statuses (kept from the demo): placed, awaiting confirmation, confirmed, preparing, ready, out for delivery, delivered, collected, cancelled, failed delivery.
- Meat features kept: price per kg, actual weight entered at packing (price recalculated), cut and preparation options with fees, fresh/frozen labels, insulated-bag check, maximum delivery time.

### 8.9 Payments (PayMongo)

- Methods: GCash, Maya, cards through PayMongo; customer wallet (full or partial); cash on delivery; pay at pickup.
- The **PayMongo payment intent status is the source of truth** for each payment. Our `payments.intent_status` mirrors it.
- **Webhooks** are verified by signature and stored in `payment_webhook_events` with the provider's event ID unique, so a repeated webhook is processed once.

### 8.10 Customer wallet and refunds

| Rule | How |
|---|---|
| One wallet per customer | `wallets.customer_id` unique |
| Ledger | `wallet_transactions`, append-only: type, amount, balance after, order or refund reference, created by, time |
| Types | `refund_credit`, `order_payment`, `order_payment_reversal`, `adjustment` |
| Money | Integer centavos; balance can never go below 0 (database check) |
| Safety | Database transaction + row lock; unique `reference_key` per refund or payment |
| Refunds | **Go to the wallet.** Full or partial; restock where appropriate (`refund_items.restock`) |
| No cash-out | **No withdraw or cash-out UI or endpoint exists.** Balance is spent only on shop orders |
| Paying with the wallet | Full or partial at checkout; the rest through PayMongo. Recorded as `order_payment` with the order's idempotency key |
| Refund of a wallet-paid order | Amount goes back to the wallet |
| Customer view | Balance and transaction history |
| Admin | View wallets; manual adjustments protected by `wallet.update`, with a required reason, written to the audit log |

### 8.11 Receipts, invoices and emails

- **Sales invoice generation is OFF** through `SALES_INVOICE_ENABLED=false`, and its UI is hidden. The code is kept. The official BIR sales invoice comes from the client's separate POS system.
- Emails built with React Email (`email_template` enum):
  - `password_reset`: password reset link
  - `staff_invite`: new internal user account
  - `order_confirmation`: every discount per item, including Senior/PWD
  - `refund_notice`: amount credited to the wallet and the new balance
  - `support_message`: support form message to the shop's help desk inbox
- Order and refund emails are labeled **"Order confirmation" / "Refund notice — not an official receipt or invoice"**.
- Every sent email is logged in `email_logs`.

### 8.12 Theme

- Only the **super admin** can change the theme (`theme` module). Blocked for admin and lower roles.
- Settings: primary color, accent color, logo, light/dark default. Stored in `theme_settings`, applied as CSS variables at page load.
- **Default theme: a lighter design.** (The client also asked to rename the shop and change colors later.)

### 8.13 Files

| File | Bucket | Access |
|---|---|---|
| Product images | Public | CDN URL |
| Branch logo, theme logo, banners | Public | CDN URL |
| Senior/PWD ID photos | **Private** | Short-lived signed URL, permitted roles only |
| Proof-of-delivery photos | Private | Signed URL, staff only |
| Receiving photos (supplier delivery receipt) | Private | Signed URL, staff only |
| CSV imports, database backups | Private | Server only |

The database stores only the storage key, URL and metadata (size, type, dimensions). Upload through pre-signed URLs; images resized and served as WebP.

### 8.14 Support

Email help desk: the support form saves a `support_tickets` row and emails the shop's help desk address. No live chat.

### 8.15 Notifications and live updates

- Order Desk refreshes open orders every 5 seconds; order tracking every 10 seconds (TanStack Query).
- Web Push to customers (order status) and riders (new assignment), with subscriptions in `push_subscriptions`.
- In-app notification list in `notifications`.

### 8.16 Platform owner controls (kept from the client proposal)

- `feature_flags`: super admin switches features on or off. Seeded OFF: walk-in and phone orders (Counter), rider–customer messages. Kept ON: delivery, pickup, inventory, reports.
- `plan_limits`: limits on branches, staff accounts, riders and products.
- `audit_logs`: every important change (prices, stock, roles, permissions, wallet adjustments, Senior/PWD approvals, feature switches) with who, when, old and new values.

### 8.17 Riders and delivery (kept from the client proposal)

- `riders`: one profile per rider user (vehicle, plate number, status, last known position).
- `delivery_zones`: per-branch zones with flat, distance-based or tiered fees, minimum order and ETA.
- `proof_of_delivery`: photo, PIN or signature, plus cash collected for cash-on-delivery orders.
- `cod_remittances`: cash handed over by the rider to the branch.
- Navigation opens Google Maps or Waze with the destination pin.

---

## 9. Pricing function (one server function)

`priceCart(cart, customer, now, options)` runs on the server for the storefront, cart and checkout. For each line:

1. **Base unit price** = `branch_products.price_cents` (per piece, or per kg for weighed products).
2. **Store discounts** (8.4): apply to the unit price; result = store unit price.
3. **Line amount** = unit price × quantity (pieces), or × weight in kg for weighed items, rounded to the centavo. Cut fees are added after discounts and are not discounted.
4. **Senior/PWD** (8.5), only when the customer is approved, the toggle is on and the item is eligible: rate × regular line amount, limited by the remaining cap; compare with the store-discount line amount and keep the lower when not combinable.
5. **Floor and rounding:** never below ₱0; centavos only.
6. **Order total** = sum of lines + delivery fee − wallet amount applied. The rest is charged through PayMongo, or collected as cash.

Weighed products are priced first on the estimated weight, then repriced on the **actual weight** entered at packing (proposed handling, to confirm):

- **Cash on delivery / pay at pickup:** the customer pays the repriced total.
- **Prepaid (PayMongo or wallet), actual costs less:** the difference is credited to the wallet as a `refund_credit`.
- **Prepaid, actual costs more:** staff call the customer; the difference is collected on delivery, or the item is trimmed to the paid weight.

---

## 10. Hosting and deployment (Hostinger)

| Item | Setting |
|---|---|
| Plan | Hostinger plan with managed Node.js apps (Business web hosting or Cloud) — **plan to confirm** |
| Runtime | Node.js 22 LTS |
| Build | `next build` with `output: "standalone"`; deploy from GitHub |
| Domain, DNS, SSL | Hostinger domain and free SSL |
| Scheduled jobs | Hostinger cron calls protected endpoints (low-stock alerts, optional expiry write-off, nightly backup) |
| Logs | Hostinger app logs + error reporting (proposed: Sentry free tier) |

---

## 11. Environments and env vars

| Environment | Branch | Database | URL |
|---|---|---|---|
| Local | any | Neon dev branch or local Postgres | localhost |
| Staging | `dev` | Neon branch `staging` | staging subdomain |
| Production | `main` | Neon `main` branch | client domain |

| Env var | Purpose |
|---|---|
| `DATABASE_URL` | Neon pooled connection |
| `DIRECT_URL` | Neon direct connection (migrations) |
| `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` | Session signing and site URL |
| `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD` | Seeded super admin |
| `ID_ENCRYPTION_KEY` | Encrypts Senior/PWD ID numbers |
| `RESEND_API_KEY`, `EMAIL_FROM`, `SUPPORT_INBOX` | Email sending |
| `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_BUCKET_PUBLIC`, `S3_BUCKET_PRIVATE`, `PUBLIC_FILES_URL` | Object storage |
| `PAYMONGO_SECRET_KEY`, `PAYMONGO_PUBLIC_KEY`, `PAYMONGO_WEBHOOK_SECRET` | Payments |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Web Push |
| `CRON_SECRET` | Protects scheduled-job endpoints |
| `SALES_INVOICE_ENABLED` | `false` |
| `GOOGLE_SIGNIN_ENABLED` | `false` (Google sign-in code kept but switched off) |

All values are validated by Zod at startup and never committed to the repository.

---

## 12. Reliability review (to report after Phase 0)

| Check | Plan |
|---|---|
| Prisma/Neon connection pooling | Pooled `DATABASE_URL`; one Prisma Client per process |
| Neon cold starts | Measure first-query delay after idle; decide on scale-to-zero for production |
| N+1 queries | Use `include`/`select` and batch queries on list pages |
| Missing indexes | Index list in 6.3; check slow queries with `EXPLAIN ANALYZE` |
| Unoptimized images | Resize on upload, WebP, `next/image` with fixed sizes |
| Slow PSGC dropdowns | Load per level by parent code, cache responses, never load all barangays at once |

---

## 13. Testing

Unit tests (Vitest), **required**:

- **Store discounts:** inactive; not started yet; expired; wrong branch; minimum quantity not met; usage limit reached; per-customer limit reached; several stackable discounts in priority order; exclusive vs stacked (picks the lower price); price floor at ₱0; centavo rounding.
- **Senior/PWD:** not approved → none; non-eligible item → none; cap partly used → only up to the remaining cap; cap fully used → none; new period → cap resets; store promo bigger → store promo used, and the reverse; never both when not combinable; cancel or refund → usage reversed; config change applies to new orders only.
- **Wallet:** retry never credits or charges twice; balance never below 0; no cash-out route exists.
- **Auth and permissions** (Playwright + API calls): customer blocked from admin pages and APIs; staff blocked from other branches and from actions their role lacks.

Plus a written manual test checklist after each phase.

---

## 14. Monthly cost (estimates — check current prices before go-live)

| Service | Estimate |
|---|---|
| Neon (Free plan while building) | ₱0. Free: 100 CU-hours per project per month, 1 GB storage per project, scale to zero after 5 minutes |
| Neon (Launch plan in production) | Usage-based: US$0.106 per CU-hour + US$0.35 per GB-month, no minimum. About US$10–20 a month for a 0.25 CU compute open during store hours |
| Hostinger (Node.js hosting + domain) | Depends on the plan and promo price on Hostinger's Philippine page |
| Object storage (Cloudflare R2) | Free up to 10 GB, then US$0.015 per GB-month |
| Email (Resend) | Free tier while volume is low |
| PayMongo | Per-transaction fees, paid by the client |

---

## 15. Build order

1. **Phase 0:** authentication + authorization → **stop for approval**
2. Branches (address link, drop `city`)
3. Item master + `branch_products` + categories
4. Discounts
5. Senior Citizen / PWD special discount
6. Inventory with expiry
7. Addresses (PSGC + map)
8. Orders, payments, wallet, refunds
9. Emails + invoice flag
10. Theme
11. Support
12. Reliability review

After each phase: a summary of what changed and how to test it.

---

## 16. Scope check against the signed client proposal (2026-11-20)

For the supervisor and boss to decide whether the client should be told or billed:

| Item | Client proposal | Supervisor's spec |
|---|---|---|
| Google sign-in | Listed ("Google Authentication") | **Disabled** for now (code kept; can be switched back on) |
| Branches | Phase 1 = single branch | Multi-branch item master and per-branch pricing |
| Store discounts | Not listed | Added |
| Senior Citizen / PWD discount | Not listed | Added |
| Customer wallet and refunds | Not listed | Added |
| Inventory expiry batches | "Stock Monitoring" only | Added |
| PSGC address format | Not listed | Added |
| Theme editor | Not listed | Added |
| Email help desk | Not listed | Added |

---

## 17. Database tables at a glance (matches the ERD)

| Area | Tables | Purpose |
|---|---|---|
| Login | `users`, `sessions`, `accounts`, `verifications`, `rate_limits` | Better Auth: accounts, password hash (`accounts.password`), sessions, reset tokens, rate-limit counters |
| Access control | `modules`, `actions`, `permissions`, `roles`, `role_permissions` | Role-based permissions (section 5) |
| Customers | `customers`, `addresses` | Customer profile; PH-format addresses for customers and branches |
| PSGC | `psgc_regions`, `psgc_provinces`, `psgc_cities`, `psgc_barangays` | Official address lists for the cascading dropdowns |
| Wallet | `wallets`, `wallet_transactions` | Store-credit balance and its append-only ledger |
| Orders | `orders`, `order_items`, `order_item_discounts`, `order_events` | Order header, lines with price snapshots, every discount applied, status history |
| Payments and refunds | `payments`, `payment_webhook_events`, `refunds`, `refund_items` | PayMongo intents, webhook log, refunds to the wallet with per-item restock |
| Branches and delivery | `branches`, `delivery_zones`, `riders`, `proof_of_delivery`, `cod_remittances` | Branch details, delivery fees, rider profiles, proof of delivery, cash hand-over |
| Item master | `products`, `product_images`, `categories`, `product_categories`, `cut_options`, `product_cut_options` | Shared product details, images, nested categories, cut and preparation options |
| Branch listings | `branch_products`, `discounts` | Per-branch price and availability; per-branch-product discounts |
| Senior Citizen / PWD | `special_discount_programs`, `special_discount_program_categories`, `special_discount_program_history`, `special_discount_applications`, `special_discount_usages`, `special_discount_usage_entries` | Configurable programs, eligible categories, change history, customer ID applications, usage per period and its per-order entries |
| Inventory | `inventory_batches`, `inventory_movements`, `suppliers`, `receivings`, `receiving_lines`, `stock_counts`, `stock_count_lines` | Stock by batch and expiry, stock ledger, suppliers, deliveries received, physical counts |
| Settings and platform | `settings`, `theme_settings`, `feature_flags`, `plan_limits`, `audit_logs` | Shop rules (global or per branch), theme, feature switches, plan limits, audit trail |
| Notifications and support | `notifications`, `push_subscriptions`, `email_logs`, `support_tickets` | In-app notices, Web Push devices, sent-email log, help desk tickets |

Total: **61 tables** and **35 enums** (enum values are listed in the ERD).

---

## 18. Open questions for the supervisor

1. **Email verification** at registration: add it or not?
2. **Hostinger plan:** Business web hosting or Cloud?
3. **Object storage:** Cloudflare R2 (proposed) or another provider?
4. **Email sending:** Resend (proposed) or Hostinger SMTP?
5. **Auth library:** Better Auth (proposed) — OK?
6. **Expired stock:** write off automatically on a schedule, or by hand?
7. **Riders:** confirm they are branch staff with a Rider role.
8. **Scope additions** in section 16: inform or bill the client?
9. **Weight difference on prepaid orders** (section 9): is the proposed handling OK?
10. **Extra modules** `riders`, `delivery_zones`, `reports`, `support`, `audit_logs` (section 5.2): OK to add?
