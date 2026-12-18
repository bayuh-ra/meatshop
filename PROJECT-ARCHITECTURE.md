# Meat Shop Platform — Project Architecture

How the production app is put together: the layers, where each kind of code lives, how auth and permissions work, the data model, and what is real versus still prototype. Read this before adding a module. For commands and setup see [README.md](README.md); for the step-by-step rules Claude Code follows see [CLAUDE.md](CLAUDE.md).

**Sources, newest wins when they disagree:**

1. Supervisor decisions (meetings Dec 2 and Dec 5, 2026)
2. [docs/TECH-STACK.md](docs/TECH-STACK.md) — version 2, Dec 2, 2026 (supervisor-reviewed)
3. `docs/Meat-Shop-Platform-Specification-v6.docx` — Nov 14, 2026 (client spec)
4. The repo itself, for anything that is already built

## Where the documents differ from the repo today (Dec 8, 2026)

| Topic | Documents say | Repo actually has |
| --- | --- | --- |
| Login method | Spec: Google or username + password | Username + password (staff and customers). Email only for verification and reset. Google code kept, off behind `GOOGLE_SIGNIN_ENABLED` |
| Phase 1 roles | Spec: Admin, Cashier, Rider | Seeded: Super Admin, Admin, Branch Manager, Order Desk, Butcher / Packer, Rider (+ any custom role an admin creates) |
| Refunds | Spec: through the gateway dashboard | TECH-STACK v2: **refunds go to the customer wallet** (store credit). Not built yet |
| Stock | Spec: one on-hand number per product | TECH-STACK v2: batches with expiry dates per branch product. Not built yet |
| Hosting | Spec: any cloud; TECH-STACK: Hostinger managed Node.js | Not deployed yet. Runs locally against the Neon dev database |
| File storage | Cloudflare R2 (proposed) | Not set up. Product images are still static demo photos |
| Payments | PayMongo + webhooks + wallet + COD | Tables exist (`Payment`, `PaymentWebhookEvent`, `Wallet…`); no code yet |
| Module switches | Server-side, LAP IT only | Still the localStorage demo (`lib/platform.ts`, `app/platform/*`). Only `plan_limits` is real |
| Theme | Super admin edits colours and logo | Tokens in `app/globals.css`; the `ThemeSetting` table exists but has no screen |
| Screens | All modules | Real: auth, Admin access (users, roles, permissions, actions), Branches, Suppliers, Categories, Cuts & prep options. Everything else is prototype |

---

## 1. System overview

One Next.js app serves four front ends and one API.

```text
                 ┌──────────────────────────── Next.js 16 app ────────────────────────────┐
 Shopper  ──────▶│ (shop)/        storefront, no prefix          /login  /sign-up            │
 Staff    ──────▶│ internal/      back office  /internal/...      /internal/login             │
 Rider    ──────▶│ rider/         rider app    /rider/...         /rider/login                │
 LAP IT   ──────▶│ platform/      LAP IT console /platform/...    /platform/login             │
                 │                                                                          │
                 │ api/auth/[...all]  Better Auth      api/register  customer sign-up       │
                 │ api/admin/*        back-office API (permission-guarded)                   │
                 └───────────────┬──────────────────────────────────────────────────────────┘
                                 │ Prisma 7 (pg driver adapter, pooled DATABASE_URL)
                                 ▼
                     PostgreSQL on Neon (~60 tables, 35 enums)
                                 │
              Resend (email) · PayMongo (planned) · R2 (planned) · OpenStreetMap/Leaflet
```

- **API routes only, no server actions.** A mobile app may use the same API later, and an API route makes every endpoint, its permission check and its input schema explicit in one file.
- **Phone-first.** Every screen must work from 360 px wide.

## 2. Request lifecycle

```text
browser
  └─▶ proxy.ts ............ optimistic: is there a session cookie? classifyPath() → public | customer | staff | rider | api-admin
        │                    no cookie → redirect to loginFor(path)?next=… (pages) or 401 JSON (api-admin)
        ▼
  server page ............. requireInternal() / requireCustomer()  → can(actor, module, 'read') → services → render
  or API route ............ withApi( requirePermission(module, action) → schema.parse(body) → service(actor, input) → Response.json )
        ▼
  service ................. business rules, scope checks, plan limits, transaction
        ▼
  prisma/helper ........... the only Prisma queries
        ▼
  Neon Postgres
```

The proxy is **not** security — it only avoids rendering a page for someone with no cookie. The real checks are `requireInternal()` / `requireUser()` (who is this, are they active) and `requirePermission()` / `can()` (may they do this). Every API route and every server page calls them.

## 3. Layer boundaries

Each layer has one responsibility. Put code in the wrong one and it either gets duplicated, skips a check, or becomes hard to test.

| Layer | Folder | Owns | Must not |
| --- | --- | --- | --- |
| Schema | `schema/<entity>.ts` | Zod rules for one input shape, shared by the form and the API | import anything server-only |
| Route | `app/api/admin/<entities>/route.ts`, `[id]/route.ts` | The request: `withApi`, `requirePermission`, `schema.parse`, call one service, `Response.json` | contain business rules or Prisma calls |
| Service | `services/<entity>.ts` or `services/<area>/` | Business rules: who may act on what (scope), plan limits, duplicates → `HttpError`, and the transaction that keeps a check and its write together | read the request or cookies; build HTTP responses; write raw SQL other than through helpers |
| Prisma helper | `prisma/helper/<entity>.ts` | Every Prisma query; each takes `db: Db = prisma` so a service can pass its transaction | contain rules or permission checks |
| Pure rules | `lib/` (e.g. `lib/rbac/permissions.ts`) and, later, `services/<area>/<rule>.ts` | Calculations true no matter who calls them: pricing, discounts, weight tolerance, stock availability | import Prisma, `next/*` or the session |
| Hook | `hooks/use-<entities>.ts` | Client data: `createCrudHooks` over `apiFetch`, cache keys, refreshing related lists | contain rules the server must enforce |
| Screen | `app/internal/<area>/<entities>/` | Server page (authorize + load) → `_components/` client manager, columns, form | call Prisma or services from a client component |

**How this differs from Gab's timer project.** The timer uses server actions, so its services are pure functions and the action owns the transaction. Here the API route stays thin and the **service owns the transaction**, because a rule and its write must be atomic (e.g. "count open branches, then insert" for the plan limit). Calculations that the browser also needs (a live price preview, a discount preview) must still be pure functions with no Prisma, so the screen and the server share one copy — put those in a pure module and call it from the service.

**Two questions settle most cases:**

- *Can the rule be stated without a database or a request?* "A closed branch does not count toward the plan limit" is a rule → service (or a pure function). "Count branches where status ≠ closed" is a query → helper.
- *Does the browser need the same answer live?* Then the rule must be a pure function both the screen and the service import.

## 4. Error contract

Services and routes **throw**; `withApi` ([lib/http.ts](lib/http.ts)) converts:

| Thrown | Status | JSON |
| --- | --- | --- |
| `HttpError(status, code, message?, fields?)` | `status` | `{ error: code, message, fields }` |
| `ZodError` (from `schema.parse`) | 400 | `{ error: 'VALIDATION', fields }` |
| Next.js redirect / notFound | — | passed through |
| anything else | 500 | `{ error: 'INTERNAL' }` (logged) |

Common codes: `UNAUTHENTICATED` 401, `FORBIDDEN` 403, `NOT_FOUND` 404, `DUPLICATE` 409 (with `fields`), `PLAN_LIMIT` 409, `RATE_LIMITED` 429. On the client, `apiFetch` throws `ApiError` with the same fields, `applyApiError` puts field errors on the form, and `errorMessage` gives a safe sentence for everything else.

## 5. Authentication

Better Auth, configured in [lib/auth/auth.ts](lib/auth/auth.ts).

| Setting | Value |
| --- | --- |
| Method | Username + password (Better Auth `username` plugin; email login switched off). Username: 4–20 chars, `a-z 0-9 . _`, starts with a letter, unique. Google off (code kept) |
| Password hashing | Argon2id (`@node-rs/argon2`, [lib/auth/password.ts](lib/auth/password.ts)) |
| Email verification | Required before login; link valid 24 h; a fresh link is sent on an unverified login attempt |
| Password reset | Link valid 1 h; all sessions revoked on reset; same answer for known and unknown emails |
| Sessions | 7 days, refreshed daily. Suspended or deactivated users get no session and are treated as signed out |
| Account creation | Public `/sign-up/email` is disabled. Customers sign up through `app/api/register` (Zod + rate limit); staff and riders are created by an admin through `createUserWithPassword` |
| Rate limits | Rules in `constants/auth.ts` (`AUTH_RATE_LIMIT_RULES`, keyed by Better Auth endpoint paths such as `/sign-in/username`), stored in the database: login 5 per 15 min, username check 30 per min, reset 3 per hour, verification email 3 per hour, sign-up 5 per hour per IP |
| Emails | React Email templates in `components/email/` (verify, reset, staff invite), sent by `lib/email/send.ts` through Resend; printed to the console in development when no key is set |

`getCurrentUser()` ([lib/auth/session.ts](lib/auth/session.ts)) loads the session once per request (React `cache`) and returns a `SessionUser`: id, email, `userType`, status, `roleId`, `branchId`, `roleScope`.

## 6. Authorization

### 6.1 Model

```text
Module (products, orders, branches, users, …)  ×  Action (create, read, update, delete)
        └──────────────▶ Permission ◀── RolePermission ──▶ Role (scope: platform | all_branches | own_branch)
                                                                  ▲
User (userType: super_admin | admin | branch_staff | customer, roleId, branchId)
```

- Modules, actions and default roles are reference data in [prisma/seed-data.ts](prisma/seed-data.ts); the seed upserts them.
- `can(user, module, action)` ([lib/rbac/can.ts](lib/rbac/can.ts)) loads the role's permissions once per request. It denies when the role's scope does not match the user type (a branch staff member assigned an all-branches role gets nothing).

### 6.2 Levels

| Level | Sees | Created by |
| --- | --- | --- |
| Super admin (LAP IT) | Only the `/platform` console (login `/platform/login`). Refused in `/internal` and on `/api/admin/*` (`requireInternal`) | Seed (`SUPER_ADMIN_EMAIL/USERNAME/PASSWORD`) |
| Admin (client owner) | All branches; no theme | Super admin |
| Branch staff (manager, order desk, butcher/packer, rider) | Own branch only, only what the role allows | Platform or admin |
| Customer | Storefront and own data | Self sign-up |

### 6.3 Rules enforced in services

- **Branch scope:** `canAccessBranch` / `branchWhere` ([lib/rbac/branch.ts](lib/rbac/branch.ts)) limit branch staff to their branch.
- **Shop-wide master data** (branches, item master) needs an all-branches actor: `actorRank(actor) < SCOPE_RANK.all_branches` → 403.
- **Grant ceiling:** an actor can only grant permissions they hold and cannot manage a role wider than their own ([services/access/shared.ts](services/access/shared.ts)). `theme` is super-admin only.
- **Plan limits:** `plan_limits` rows (e.g. `branches`) are checked in the service inside the write's transaction, after `lockPlanLimit` (a Postgres advisory lock) so two saves at once queue instead of both passing. No row = no limit.
- **Module switches** (planned): a module LAP IT switches off is hidden and blocked on the server for everyone. Today this is still the localStorage demo.

## 7. Data model

[prisma/schema.prisma](prisma/schema.prisma), migrations in `prisma/migrations/`.

| Area | Models |
| --- | --- |
| Auth | `User`, `Session`, `Account`, `Verification`, `RateLimit` |
| Access | `Module`, `Action`, `Permission`, `Role`, `RolePermission` |
| Places | `Branch`, `Address`, `PsgcRegion`, `PsgcProvince`, `PsgcCity`, `PsgcBarangay`, `DeliveryZone` |
| Catalog | `Product`, `ProductImage`, `Category` (nested), `ProductCategory`, `CutOption` (+ `CutOptionCategory`), `ProductCutOption`, `BranchProduct` (per-branch price + availability) |
| Pricing | `Discount`, `SpecialDiscountProgram` (+ `…Category`, `…History`, `…Application`, `…Usage`, `…UsageEntry`) |
| Inventory | `InventoryBatch` (expiry), `InventoryMovement` (ledger), `Supplier`, `Receiving`, `ReceivingLine`, `PhysicalCount`, `PhysicalCountLine` |
| Orders | `Customer`, `Order`, `OrderItem`, `OrderItemDiscount`, `OrderEvent` |
| Money | `Payment`, `PaymentWebhookEvent`, `Refund`, `RefundItem`, `Wallet`, `WalletTransaction`, `CodRemittance` |
| Delivery | `Rider`, `ProofOfDelivery` |
| Platform | `Setting`, `ThemeSetting`, `FeatureFlag`, `PlanLimit`, `AuditLog`, `Notification`, `PushSubscription`, `EmailLog`, `SupportTicket` |

**Conventions** (from TECH-STACK v2):

| Item | Rule |
| --- | --- |
| IDs | `uuid(7)` strings; business codes (branch `code`, product SKU) are separate unique columns |
| Money | Integer **centavos** (`*_cents`), never floats. ₱1,250.50 = `125050` |
| Weight | Integer **grams** (`*_g`). 1.25 kg = `1250` |
| Stock quantity | Integer base units: grams for weighed products, pieces otherwise |
| Times | `timestamptz`, shown in Asia/Manila |
| Fixed lists | Postgres enums |
| Names | Prisma models in PascalCase, tables snake_case plural via `@@map` |
| Deletes | No soft deletes. Records others refer to get a status instead (a branch is `closed`) |
| Append-only | `inventory_movements`, `wallet_transactions`, `order_events`, `audit_logs`, `special_discount_program_history` — never updated or deleted |

**Transactions, locking, idempotency:**

- Orders, discount usage, Senior/PWD usage and wallet changes are written in **one transaction** (`prisma.$transaction`).
- Wallet rows are locked (`SELECT … FOR UPDATE`) before the balance changes; plan limits use an advisory lock.
- Every money-moving write carries a unique key (order idempotency key, refund key, payment intent ID), so a retry never applies twice. PayMongo webhooks are stored with the provider's event ID unique.
- Orders keep **snapshots** (address, item names, prices, applied discounts, masked Senior/PWD ID) so later edits never change a past order.

**Migrations:** `pnpm exec prisma migrate dev` locally, `migrate deploy` for staging then production. Any migration that drops, renames or moves data goes to the supervisor first with a data plan. Never run a destructive migration against production.

## 8. Business rules and where they will live

| Rule | Source | Where | Status |
| --- | --- | --- | --- |
| Branch code unique, uppercase; closed branches don't count toward the limit | TECH-STACK 8.1, spec | `services/branches.ts` | Built |
| Item master vs per-branch price/availability | TECH-STACK 8.2 | `services/products.ts`, `services/branch-products.ts` | Next |
| Nested categories, no circular parent (Zod + server) | TECH-STACK 8.3 | `schema/category.ts`, `services/categories.ts` | Next |
| Meat priced per kg; weight + cut/prep options; price locked at order | Spec, TECH-STACK 8.8 | pure pricing module + order service | Planned |
| Actual weight at packing; small difference auto, bigger needs shopper OK | Spec | order service | Planned (tolerance default open) |
| Per-branch discounts, stackable vs exclusive, lowest price wins | TECH-STACK 8.4 | pure `getApplicableDiscounts` / `priceLine` | Planned |
| Senior/PWD discount with weekly cap, never doubled with promos | TECH-STACK 8.5 | special-discount service | Planned |
| Available stock = non-expired batches; earliest expiry first; every change is a movement | TECH-STACK 8.7 | inventory service | Planned |
| Order statuses and confirmation (paid + unflagged auto-confirms) | Spec, TECH-STACK 8.8 | order service | Planned |
| Payments via PayMongo; intent status is the truth; webhooks idempotent | TECH-STACK 8.9 | payments service + webhook route | Planned |
| Refunds go to the wallet; no cash-out | TECH-STACK 8.10 | wallet service | Planned |
| Addresses: PSGC dropdowns + 4-digit postal code + map pin | TECH-STACK 8.6 | address schema/service | PSGC import script ready (`pnpm psgc:import`) |
| Official receipts come from the client's POS; ours say "not an official receipt" | Spec, TECH-STACK 8.11 | order summary | Planned |

**Wording:** "Order Desk" (never POS), "Login" / "Sign up" (never sign in / register). Riders are the shop's own only.

## 9. Front-end architecture

- **Server page** (`page.tsx`): `requireInternal()` → `can(actor, module, 'read')` or redirect to `/unauthorized` → load data and the other `can()` flags with `Promise.all` → render the client manager with `perms`.
- **Client manager** (`_components/<entities>-manager.tsx`): `use<Entities>(initial)` (server data as `initialData`), `useFormDialog`, `PageHeader`, `DataTable` with `columns.tsx`, and the `<Entity>Form`.
- **Form** (`_components/<entity>-form.tsx`): `FormDialog` → `useForm` + `zodResolver(<entity>Schema)` + `FormProvider` → shared fields → mutation hook → `applyApiError` on failure.
- **Data:** TanStack Query; keys in `constants/query-keys.ts`; mutations refresh every list that shows the data.
- **Shared helpers first** — `createCrudHooks`, `useFormDialog`, `FormDialog`, `PageHeader`, data table, form fields. New repeated code becomes a helper the second time it appears (see CLAUDE.md).
- **Styling:** shadcn components + Tailwind. Colours and fonts only through theme tokens in `app/globals.css`; `className` is for layout.

Reference implementation: **Branches** — `schema/branch.ts` → `app/api/admin/branches/` → `services/branches.ts` → `prisma/helper/branch.ts` → `hooks/use-branches.ts` → `app/internal/admin/branches/`.

## 10. Prototype → real migration

The repo began as a localStorage demo (`contexts/store.tsx`, `lib/seed.ts`, `lib/logic.ts`, `types/index.ts`). Its fake records were removed on Dec 8, so screens not yet on the database show empty states; only the demo login, roles, settings and platform switches remain in it. Screens are moved to the database one module at a time, **master data first**, never by extending the store.

| Area | Status |
| --- | --- |
| Login, sign-up, verify, reset (customer, staff, rider) | Real |
| Users, roles, permissions, actions | Real |
| Branches | Real |
| Suppliers | Real |
| Categories (photos in the Neon `catalog-images` bucket, `lib/storage.ts`) | Real |
| Cuts & prep options (offered on top-level categories; `products` permission) | Real |
| Products, branch products | Next (prototype today) |
| Inventory, orders, Order Desk, delivery, riders, customers, promotions, reports, support | Prototype |
| Super Admin (modules, limits, admins, log) | Prototype UI; `plan_limits` table is real |
| Storefront `(shop)` and rider app screens | Prototype (logins are real) |

When moving a screen: build the API + service + helper + hooks, replace the store reads, take its path out of any demo module switch in `lib/platform.ts`, and add unit tests for its schema and service rules.

## 11. Environments and deployment

| Environment | Where | Database | Status |
| --- | --- | --- | --- |
| Local | `pnpm dev:prod` on :3100 | Neon **dev** | In use |
| Staging | Hostinger managed Node.js (planned) | Neon branch | Not set up |
| Production | Hostinger managed Node.js (planned), own domain + SSL | Neon production (Singapore region proposed) | Not set up |

- `lib/env.ts` validates env vars at startup and **refuses a production build** without a Resend key, a real `EMAIL_FROM` and an `https://` `BETTER_AUTH_URL`.
- Email "from" must be on a verified domain (DNS records in Hostinger).
- Backups: Neon point-in-time restore plus a scheduled `pg_dump` to object storage (planned).
- Test locally, not on Vercel's free tier.
- To confirm: pnpm support on Hostinger before the first deploy.

## 12. Testing

| Kind | Tool | Covers |
| --- | --- | --- |
| Unit | Vitest (`tests/unit`, `pnpm test`) | Zod schemas, services with Prisma mocked, route handlers, auth helpers, RBAC, env parsing, rate limit |
| End-to-end | Playwright (`tests/e2e`, `pnpm test:e2e`) | Login and access rules against a running server on :3100 and the dev database |
| Manual | Browser on :3100 | Every changed screen before it is called done |

Write the failing test first for schema and service rules. E2E tests leave `e2e-…@example.test` users and `E2E*` roles in the dev database.

## 13. Folder structure

```text
app/(auth)            login, sign-up, verify, forgot/reset — customer, internal/, rider/
app/(shop)            storefront
app/internal          back office (admin/, platform/, catalog/, orders/, inventory/, delivery/, …)
app/rider             rider app
app/api               auth/[...all], register, admin/*
components/           shared by 2+ routes: auth, data-table, delivery, email, forms, providers, rbac, shopper, ui (shadcn), page-header
constants/            routes, query keys, flags
contexts/             prototype store (legacy)
hooks/                createCrudHooks, useFormDialog, use<Entities>, use-data-table-client
lib/                  auth/, rbac/, email/, http, api-client, form-errors, env, db, rate-limit, route-access
prisma/               schema.prisma, migrations/, helper/, seed.ts, seed-data.ts, psgc-data.ts, load-env.ts, generated/
public/images/        logos, photos/
scripts/              e2e-setup.ts, psgc-import.ts (run with pnpm e2e:setup / pnpm psgc:import)
schema/               Zod schemas
services/             business rules (branches.ts, access/)
tests/                unit/, e2e/
types/                shared types
proxy.ts              optimistic login check per route kind
```

## 14. Known issues and open questions

| Item | Impact | Next step |
| --- | --- | --- |
| `pnpm e2e:setup` upserts branches directly | Can push open branches past the plan limit in the dev database | Run only when needed; consider closing E2E branches or seeding them closed |
| Older screens use hex colours | Theme change won't reach them | Switch to tokens when each screen moves to the database |
| `components/ui/button.tsx` hard-codes hex colours | Same | Change to `bg-primary` in its own small change |
| Lint error in `contexts/store.tsx:137` | Pre-existing, prototype only | Leave until the store is retired |
| Weight tolerance default, confirmation timeout, SMS budget | Spec leaves them open | Ask the client |
| Business name, theme colours, product fields (cuts, weight), PayMongo tier | Needed for domain, email and catalog | Client meeting Wed Dec 9, 2026 |
