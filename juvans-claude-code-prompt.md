## Stack (keep this stack)

- PostgreSQL on Neon, with Prisma ORM for the schema
- Hosting and domain on Hostinger
- Zod for ALL data validation (API inputs, forms, env vars). Standardize on it across the codebase.
- React Hook Form for ALL forms, connected to Zod with `zodResolver` (@hookform/resolvers). Use the same Zod schema on the client form and in the server-side validation.
- React Email for transactional emails

## User levels

- **Platform admin**: the highest level. Manages platform-wide settings, INCLUDING the theme (see section 9).
- **Super admin**: manages the business across ALL branches: the item master, every branch's listings, inventory, discounts, and orders.
- **Branch staff/roles**: limited to their own branch and to what their role's permissions allow.
- **Customers**: storefront only, and only their own data.

## ⚠️ PHASE 0: AUTHENTICATION + AUTHORIZATION COME FIRST (HARD GATE)

Do NOT start any other feature until authentication AND authorization are fully working, tested, and approved by me.

### 0.1 Authentication

- Email + password ONLY. NO Google sign-in or any other OAuth/social login for now. Remove or disable any existing Google sign-in code.
- Customers self-register with email + password + customer details: first name, last name, and mobile number (PH format, 09XXXXXXXXX / +639XXXXXXXXX). Address is NOT required at registration (see section 5).
- Internal users (platform admin, super admin, branch staff): email + password only. No public sign-up for them; a higher-level admin creates their accounts and assigns the role (and the branch, for branch staff).
- Hash passwords with bcrypt or argon2. Secure httpOnly cookies, logout, and session expiry.
- "Forgot password" by email, with a single-use token that expires. Rate-limit login and reset attempts.
- Validate all auth forms with React Hook Form + Zod.
- Ask me before adding email verification.

### 0.2 Authorization (role-based access with a separate Actions table)

- `Module`: e.g. products, branch_products, discounts, special_discounts, categories, inventory, orders, refunds, wallet, branches, users, roles, settings, theme.
- `Action`: admin-managed list, seeded with create, read, update, delete. These four are the only actions for now, but the design must let admins add more actions later from the admin UI (no schema change needed).
- `Permission`: one row per module + action pair (unique on moduleId + actionId).
- `Role` and `RolePermission`: link roles to permissions.
- Build admin screens to manage actions, permissions, and roles (React Hook Form + Zod).
- Enforce everything SERVER-SIDE through one helper, e.g. `can(user, "orders", "update")`, plus middleware for route protection. Hiding things in the UI is not enough.
- Branch staff are scoped to their own branch. Super admin and platform admin can see all branches.
- Customers can never reach admin routes or APIs.
- Seed the default modules, CRUD actions, and roles, plus one platform-admin account (credentials from env vars).
- Note: adding a new action in the DB only has an effect where the code checks for it with `can(...)`. List which actions each module's code checks.

### 0.3 Definition of done for Phase 0

- Customers can register, log in, log out, and reset their password.
- Admins can create internal users, actions, and roles, and assign permissions.
- A customer cannot open any admin page or API; check this with direct URL/API requests.
- A staff user cannot do actions their role doesn't allow, or see another branch's data.
- Write tests where possible, and give me a manual test checklist.
- STOP and wait for my approval.

## Requirements (start ONLY after Phase 0 is approved)

### 1. Branches

- REMOVE the `city` column from the Branch table; it's unnecessary. The branch's location comes from its linked Address record (section 5). Before dropping the column, migrate any existing branch city data into Address.
- Branch must not hold any other address columns directly either.

### 2. Products: ONE item master + per-branch stock and pricing

- `Product` (item master): created ONCE and shared by all branches. Holds the shared details: name, description, SKU / product code (unique), unit, images, categories. Edits to these happen once and apply to every branch.
- `BranchProduct`: one row per product per branch (unique on productId + branchId). Holds what differs per branch: **price**, **stock** (see section 6), and an `isAvailable`/active flag.
- **Visibility:** a branch's storefront lists ONLY products that have an active BranchProduct row for that branch. If Branch 3 doesn't carry a product, it must not appear in Branch 3.
- Listed but out-of-stock products are shown with an "Out of stock" label (not hidden).
- Super admin / platform admin:
  - Manage the item master.
  - "Add to branches" action on a product: pick one or more branches and set each one's price.
  - An overview showing each product's price, stock, and availability per branch.
- Branch staff manage only their own branch's BranchProduct rows (price, stock, availability), as their permissions allow. They cannot edit the item master unless their role allows it.

### 3. Per-branch discounts / perks (MULTIPLE discounts allowed)

- `Discount` (per branch product): branchProductId, name/label (shown to customers, e.g. "December Promo"), type (`percentage` | `fixed`), value, startsAt, endsAt (nullable), isActive, `stackable` (boolean), `priority` (number, order of applying), minQuantity (optional), usageLimit (optional, total uses), perCustomerLimit (optional), usedCount, createdBy, timestamps.
- A BranchProduct can have MULTIPLE active discounts at the same time.

#### Applicability: a discount counts ONLY if ALL of these are true

- isActive = true
- now is on/after startsAt and before endsAt (if set)
- it belongs to the SAME branch and product as the cart item (never apply another branch's discount)
- the BranchProduct is available and has non-expired stock
- cart quantity is at least minQuantity (if set)
- usageLimit and perCustomerLimit are not used up (if set)

Put this in ONE server-side function, e.g. `getApplicableDiscounts(branchProduct, quantity, customer, now)`, and use the same function for the storefront, cart, and checkout. Never trust discount or price values from the client.

#### Combining rules

- Stackable discounts combine: apply them in `priority` order, each on the remaining price. On ties, apply percentage before fixed.
- An exclusive (non-stackable) discount can't combine with any other discount. If exclusive discounts apply, compare each exclusive discount alone with all stackable discounts combined, and use whichever gives the customer the LOWEST final price.
- The final price can never go below ₱0. Round to 2 decimals (compute in centavos).

#### Admin

- Create, edit, and deactivate discounts per branch product (permission-protected).
- Validation (Zod + React Hook Form): percentage must be > 0 and ≤ 100; a fixed amount must be > 0 and not more than the branch price; endsAt must be after startsAt.
- While creating or editing a discount, show a live PREVIEW of the final price with all the product's currently active discounts applied, so the admin can see what customers will pay.
- A list of each product's discounts with status: Active / Scheduled / Expired / Inactive / Limit reached.

#### Storefront and checkout

- Show the original price crossed out, the final price, and the labels of the applied discounts.
- Recalculate discounts at checkout. If something changed since the item was added to the cart (e.g. a discount expired or hit its limit), show the customer the updated total BEFORE charging.
- Increase `usedCount` in the same database transaction that creates the order, and do it idempotently (tied to the order's idempotency key), so a retry never counts twice.

#### Order snapshot

- `OrderItemDiscount`: one row per discount applied to an order item (orderItemId, discountId, name, type, value, amountDeducted). OrderItem also keeps the unit price, total discount, and final price.
- Later changes to discounts must not change past orders.

#### Tests (required)

Unit tests for the pricing function covering: inactive, not started yet, expired, wrong branch, min quantity not met, usage limit reached, per-customer limit reached, multiple stackable discounts in priority order, exclusive vs stacked (picks the lower price), the price floor at ₱0, and centavo rounding.

- Design it so more perk types can be added later (e.g. buy X get Y, bundle price), but don't build those now; ask me first.

### 3A. Senior Citizen / PWD special discount (handled in THIS app, CONFIGURABLE)

Senior Citizen and PWD discounts are calculated in this app, and every rule value must be configurable by an authorized admin (permission: special_discounts module). Nothing should be hard-coded, because the government changes these rates and caps.

#### Configuration (`SpecialDiscountProgram`)

- One row per program: Senior Citizen, PWD (admins can add more later).
- Configurable fields:
  - name
  - rate % (default 5)
  - purchase cap amount per period (default ₱2,500)
  - period (default weekly; configurable week start day)
  - unused cap carries over (default false)
  - `vatExempt` (default false)
  - `combinableWithPromos` (default false)
  - isActive, effectiveFrom / effectiveTo
- Eligible items are configurable: an `isBasicNecessity` / `specialDiscountEligible` flag on the item master and/or a list of eligible categories. Only eligible items get the special discount.
- Keep a change history (who changed what, when), since these settings affect pricing and compliance.

#### Customer eligibility

- In their profile, a customer can apply as Senior Citizen or PWD: ID type, ID number, and an upload of the ID photo (object storage).
- Status: pending / approved / rejected (with reason). An admin with permission reviews and approves.
- Only APPROVED customers can use the discount.
- ID numbers and photos are sensitive personal data: only permitted roles can view them, never send them to the client except to the owner and those roles, and mask the ID number in lists (e.g. \*\*\*\*1234).

#### Applying it at checkout

- The customer turns on "Apply Senior Citizen / PWD discount" at checkout (only shown if approved and the cart has eligible items).
- For each eligible item, apply the rate to the regular branch price, but only up to the customer's REMAINING purchase cap for the current period.
- **No double discounts:** if `combinableWithPromos` is false, compare the item's price with store discounts (section 3 result) against the price with the special discount, and use whichever gives the customer the LOWER price. Never apply both.
- Track usage per customer per period (`SpecialDiscountUsage`: customerId, programId, periodStart, eligibleAmountUsed). Update it in the same database transaction that creates the order, idempotently. Reverse it if the order is cancelled or refunded.
- Recalculate at checkout with the same server-side pricing function; never trust client values.

#### Snapshot and records

- Record the special discount on the order in `OrderItemDiscount` (type `special_program`, program name, rate, amount), and keep the masked ID number + ID type on the order.
- Admin report: all Senior/PWD-discounted orders for a date range (date, order, customer, ID type, masked ID number, eligible amount, discount amount, branch), exportable to CSV.
- Show the special discount on the order confirmation email.

#### Tests (required)

Not approved → no discount; non-eligible item → no discount; cap partly used → discount only up to the remaining cap; cap fully used → no discount; new period → cap resets; store promo bigger than special discount → store promo used, and vice versa; never both when combinableWithPromos = false; order cancel/refund → usage reversed; config change (e.g. rate/cap) applies to new orders only.

### 4. Categories (nested, many-to-many)

- `Category` references itself (`parentId`, nullable), so categories can have sub-categories with unlimited nesting. Admins can create many sub-categories under any category.
- Categories belong to the item master: a product can be tagged with MULTIPLE categories and/or sub-categories through a join table (`ProductCategory`: productId + categoryId, unique).
- Admin UI: tree view to create, edit, and move categories, and a multi-select category picker on the product form.
- Storefront: filtering by a parent category also shows products in its sub-categories (only products available in the current branch).
- Prevent circular parents, e.g. a category can't become its own descendant.

### 5. Addresses (Philippine format + map pin)

- A separate `Address` table used by both Customer (multiple saved addresses, one marked as default) and Branch.
- Fields:
  - Region (required)
  - Province (required, except for regions with no provinces, e.g. NCR)
  - City / Municipality (required)
  - Barangay (required)
  - Postal / ZIP code (required, 4 digits)
  - Street address: house/unit no., building, street (required)
  - Landmark / delivery instructions (optional)
  - Latitude and longitude (required; from the map pin)
- Region → Province → City/Municipality → Barangay must be CASCADING dropdowns built from official PSGC data. Store both the code and the name for each level. Seed the data or serve it locally; no live third-party API at checkout.
- Map pin: drag a marker or tap the map, plus a "use my current location" button. Use the map library the project already has; if it has none, propose one (Leaflet + OSM, Mapbox, or Google Maps) and wait for my choice. Nice to have: move the map to the selected city or barangay.
- Build the form with React Hook Form + Zod: required fields, 4-digit postal code, and a valid pin.

### 6. Inventory (per branch, with expiry)

- Stock belongs to BranchProduct. Track it in batches/lots (`InventoryBatch`: branchProductId, quantity, expiryDate, receivedAt) so each batch can expire on its own date.
- Available stock = the sum of non-expired batches.
- Inventory statuses: In stock, Low stock, Out of stock, **Expired**. In the inventory list UI, place the **Expired** status/column/filter immediately to the RIGHT of the **Out** status.
- Expired stock must not be sellable and must not count toward available stock.
- Optional (ask me first): automatically deduct expired stock on a schedule.

### 7. Orders, payments, refunds, and customer wallet

- Every order/checkout request carries an idempotency key, stored with a unique constraint. A retried or double-submitted request returns the original result and never charges twice.
- The payment provider's "payment intent" status is the source of truth for each payment's status. Find which provider the code uses. Handle its webhooks idempotently.
- Store a SNAPSHOT of the delivery address on each order.
- **Customer wallet (like GrabPay wallet, store credit only):**
  - `Wallet`: one per customer.
  - `WalletTransaction`: an append-only ledger (type: refund_credit, order_payment, adjustment, etc.; amount; balance after; reference to the order/refund; who created it; timestamp).
  - Store money as integer centavos or Decimal, never float.
  - Wallet changes run in database transactions with row locking, and are idempotent (unique reference per refund/payment), so nothing is ever credited or charged twice.
  - **Refunds go to the customer's wallet.** Refunds can be full or partial, and restore stock where appropriate.
  - Customers CANNOT withdraw or cash out wallet money. The wallet balance can only be spent on orders in the shop. No cash-out UI or endpoint should exist.
  - At checkout, customers can pay with their wallet balance (full or partial; the rest is paid through the payment provider). Wallet payments are recorded as `order_payment` entries in the ledger, using the same idempotency key as the order.
  - If an order paid with wallet balance is refunded, the amount goes back to the wallet.
  - Customers can see their wallet balance and transaction history.
  - Admin can view wallets and make manual adjustments, protected by permissions and logged with a reason.

### 8. Receipts and invoices

- **Turn OFF sales invoice generation.** Disable it with a config/feature flag (e.g. `SALES_INVOICE_ENABLED=false`) and hide the related UI. Don't delete the code. The official BIR sales invoice comes from the separate POS system.
- Still send order confirmation and refund emails (React Email), listing each discount applied per item (including any Senior Citizen / PWD discount) and the wallet credit for refunds. Label them clearly as order confirmations, NOT official receipts or invoices.

### 9. Theme

- Theme customization belongs to the **platform admin**, NOT the super admin. Remove or block theme settings for super admin and lower roles (permission: theme module).
- The platform admin can customize the theme (e.g. primary/accent colors, logo, light design). Store the settings in the DB and apply them with CSS variables.
- Make the default theme a lighter design.

### 10. Files

- Store images and files outside the database (object storage). The DB stores only the URL/key and metadata.

### 11. Forms

- Use React Hook Form + zodResolver for every form, with field-level errors and submit disabled while a request is in progress.

### 12. Support

- Email-based help desk for now (support form → email). No live chat yet.

### 13. Reliability

- Look into the loading and downtime issues: Prisma/Neon connection pooling (use the pooled connection string), Neon cold starts, N+1 queries, missing indexes (branchId, productId, categoryId, foreign keys), unoptimized images, and slow PSGC dropdown loading. Report what you find.

## How to work

1. First, explore and report: the current auth setup, the current schema, what already meets each requirement above, what is missing, and what conflicts with it. Pay special attention to how products, stock, prices, and discounts are stored today vs. the item master + BranchProduct design, and to the change from an allowedActions array to an Action table. Then give a phased plan. STOP and wait for my approval.
2. Do Phase 0 completely, then STOP for my approval.
3. Show me any Prisma migration that drops or renames columns/tables or moves data (e.g. dropping Branch.city, moving price/stock into BranchProduct) before running it. Never run destructive migrations against the Neon production database. Propose how to migrate existing data.
4. After Phase 0: branches → item master + BranchProduct + categories → discounts → Senior Citizen / PWD special discount → inventory (expiry) → address (PSGC + map) → orders/payments/wallet/refunds → emails + invoice flag → theme → support → reliability.
5. Put each Zod schema in a shared location so the client form and the server import the same one.
6. After each phase, summarize what changed and how to test it.
