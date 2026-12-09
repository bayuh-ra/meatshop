# Meat Shop Delivery & Ordering Platform

Production app for **Jovanne's Meat Shop** (Digos City), built by **LAP I.T. Solutions Inc.**

A phone-first web platform for ordering fresh meat (beef, pork, chicken — priced per kg, with cut/prep options) and groceries for **delivery or pickup**. Branch staff confirm and prepare orders on the **Order Desk**, the shop's **own riders** deliver them, and **LAP IT** controls which modules and how much of each (plan limits) the client can use. Everything is web-based — no app-store apps.

- **Spec:** `docs/Meat-Shop-Platform-Specification-v6.docx` (Nov 14, 2026) · **Tech stack:** [docs/TECH-STACK.md](docs/TECH-STACK.md) · **Architecture:** [PROJECT-ARCHITECTURE.md](PROJECT-ARCHITECTURE.md) · **Developer guide for Claude Code:** [CLAUDE.md](CLAUDE.md)
- **Launch target:** Phase 1, February 2027, starting with one branch (Digos City). Phase 2 is quoted separately.

## Apps in this repo

| App | URL | Who | Status |
|---|---|---|---|
| Customer storefront | `/` (`app/(shop)`) | Shoppers: browse, order, pay, track the rider | Prototype UI, demo data removed: shows "not open yet" until products and branches move to the database |
| Back office | `/internal/...` (`app/internal`) | Staff: Order Desk, catalog, pricing, inventory, riders, settings, reports | Admin access (users, roles, permissions, actions), Branches, Suppliers, Categories and Cuts & prep options are real; the rest is prototype |
| Rider app | `/rider/...` (`app/rider`) | The shop's own riders: jobs, navigation links, proof of delivery, cash collected | Prototype UI; real rider login |
| Platform (LAP IT) | `/platform/...` (login `/platform/login`) | LAP IT only (`super_admin`): module on/off, plan limits. Kept out of `/internal` | Prototype UI (localStorage); real limits live in `plan_limits` |

Logins: customer `/login` and `/sign-up`; staff `/internal/login`; rider `/rider/login` (riders cannot sign up — an admin creates them). Wording is **"Login"** and **"Sign up"** — never "sign in" or "register" — and **"Order Desk"**, never "POS".

## Key business rules

From the spec and [docs/TECH-STACK.md](docs/TECH-STACK.md) v2 (Dec 2, supervisor-reviewed — it wins where they differ). Full list with where each rule lives: [PROJECT-ARCHITECTURE.md](PROJECT-ARCHITECTURE.md#8-business-rules-and-where-they-will-live).


- **Branches and cities:** one branch at launch; more branches/cities are capped by plan limits. Settings stack global → city → branch (most specific wins). Branches are closed, never deleted.
- **Pricing:** meat is priced per kg; the shopper picks a weight and a cut/prep option (options can add a charge). The price is locked when the order is placed. Staff enter the actual weight at packing; small differences apply automatically, bigger ones need the shopper's OK.
- **Fulfillment:** delivery and pickup are switched on/off per branch; Phase 1 has one delivery zone (radius) with a flat or distance-based fee.
- **Payments:** cash on delivery, pay at pickup, the customer wallet, and GCash/Maya/card through PayMongo (its payment status is the source of truth; webhooks are processed once). **Refunds go to the customer wallet** as store credit; there is no cash-out.
- **Discounts:** per-branch-product discounts (stackable or exclusive — the lowest price wins) and a configurable Senior Citizen / PWD discount with a weekly cap, never combined with store promos.
- **Order flow:** Placed → Awaiting confirmation → Confirmed → Preparing → (Awaiting shopper reply) → Ready → Out for delivery → Delivered / Collected; or Cancelled / Failed delivery. Paid, unflagged orders auto-confirm; rejecting needs a reason.
- **Stock:** per branch product, in **batches with expiry dates**; available stock = non-expired batches, earliest expiry sold first. Every change is a stock movement (never edited directly). Deliveries are received directly (no purchase orders at launch); opening stock by CSV.
- **Catalog:** one item master (`products`) plus per-branch price and availability (`branch_products`); categories can nest and a product can be in many.
- **Money and weight** are stored as integers: centavos and grams.
- **Modules and limits:** a module switched off by LAP IT is hidden and blocked on the server for everyone, including the Admin. Off at launch: Purchase Orders, Walk-in orders, Phone orders, Phone OTP. Reaching a plan limit shows "contact LAP IT".
- **Receipts:** the shop's existing cashier system issues official receipts; this platform shows order summaries marked "not an official receipt".
- **Audit log** cannot be edited.

## Core Library Versions

Node.js runtime: **22.x** · Database: **PostgreSQL on Neon**

Dependencies:

- next: **16.2.6**
- react / react-dom: **19.2.4**
- @prisma/client / @prisma/adapter-pg: **^7.10.1**
- better-auth: **^1.7.29**
- @node-rs/argon2: **^2.2.2** (password hashing)
- @tanstack/react-query: **^5.100.10**
- @tanstack/react-table: **^8.21.3**
- react-hook-form: **^7.92.0**
- @hookform/resolvers: **^7.0.10**
- zod: **^4.4.3**
- resend: **^6.41.0**
- @react-email/components: **^1.0.12**
- sonner: **^2.0.8**
- lucide-react: **^1.23.0**
- leaflet: **^1.9.4** (OpenStreetMap)

Dev dependencies:

- prisma: **^7.10.1**
- typescript: **^5**
- tailwindcss / @tailwindcss/postcss: **^4**
- eslint: **^9** · eslint-config-next: **16.2.6**
- vitest: **^5.1.2**
- @playwright/test: **^1.65.2**
- tsx: **^4.23.15**
- prettier: **^3.10.1**
- react-email: **^6.11.18**

UI: **shadcn/ui** (new-york style, Tailwind v4 CSS variables, lucide icons) — see `components.json`.

## Getting Started

Prerequisites: Node.js **22.x**, **pnpm 10** (`npm install -g pnpm@10.33.2`, once per computer), and access to the Neon dev database (ask the team lead for the connection strings).

```bash
pnpm install                 # installs dependencies and runs prisma generate
cp .env.example .env.local  # then fill in the values (see Environment Variables)
pnpm exec prisma migrate deploy   # apply migrations to the database in .env.local
pnpm exec prisma db seed          # modules, actions, permissions, roles, flags, plan limits, super admin
pnpm psgc:import         # Philippine regions/provinces/cities/barangays (once per database)
pnpm dev:prod            # http://localhost:3100
```

Log in to the back office at `http://localhost:3100/internal/login` with the super admin from `SUPER_ADMIN_EMAIL` / `SUPER_ADMIN_PASSWORD`.

- The seed **upserts** — it is safe to re-run and does not wipe data. Existing rows (e.g. plan limits an admin changed) are left as they are.
- `migrate`, `db seed`, `e2e:setup` and the e2e tests all write to **whatever database `.env.local` points at**. Check it before running them. Never point local tools at production.
- Test locally. Don't use Vercel's free tier for testing (CPU limits); Hostinger is for real client launches.

## Environment Variables

Copy `.env.example` to `.env.local` (the app and Prisma CLI both read `.env.local`). [lib/env.ts](lib/env.ts) validates them with Zod at startup.

```bash
DATABASE_URL="postgresql://<user>:<password>@<neon-host>/<db>?sslmode=require"          # pooled
DIRECT_URL="postgresql://<user>:<password>@<neon-direct-host>/<db>?sslmode=require"     # direct, for migrations

BETTER_AUTH_SECRET="<random 32+ char string>"
BETTER_AUTH_URL="http://localhost:3100"

SUPER_ADMIN_EMAIL="<you@example.com>"
SUPER_ADMIN_PASSWORD="<12+ characters>"

EMAIL_FROM="Meat Shop <no-reply@your-verified-domain>"
RESEND_API_KEY=""

GOOGLE_SIGNIN_ENABLED="false"
NEXT_PUBLIC_GOOGLE_SIGNIN_ENABLED="false"

# Neon Object Storage (category/product photos, bucket "catalog-images"). Filled in by `neon deploy`;
# the hosting provider needs the same four values before a deploy.
AWS_ACCESS_KEY_ID=""
AWS_SECRET_ACCESS_KEY=""
AWS_ENDPOINT_URL_S3=""
AWS_REGION=""
```

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | yes | Pooled Postgres URL the app uses at runtime |
| `DIRECT_URL` | yes | Direct (non-pooled) URL; required by Prisma for migrate/db/studio commands |
| `BETTER_AUTH_SECRET` | yes | 32+ characters; signs sessions and tokens |
| `BETTER_AUTH_URL` | yes | Base URL of the app; must be `https://` in production |
| `SUPER_ADMIN_EMAIL` | seed only | Email of the super admin the seed creates |
| `SUPER_ADMIN_PASSWORD` | seed only | 12+ characters; change after first login |
| `EMAIL_FROM` | no (yes in prod) | Sender for verification and reset emails; must be a real address on a verified domain in production |
| `RESEND_API_KEY` | no (yes in prod) | Resend key; without it (development/test only) emails are printed to the server console so you can click the links |
| `GOOGLE_SIGNIN_ENABLED` | no | `true` to allow Google sign-in on the server (off; code kept) |
| `NEXT_PUBLIC_GOOGLE_SIGNIN_ENABLED` | no | `true` to show the Google button; both flags must be `true` |
| `E2E_BASE_URL`, `E2E_ADMIN_EMAIL`, `E2E_ADMIN_PASSWORD` | e2e only | Server URL and admin login for the Playwright tests |

Anything prefixed `NEXT_PUBLIC_` ships to the browser — keep secrets out of it. Never commit `.env.local`.

## Scripts

Package manager is **pnpm** (`packageManager` in `package.json`; installs are strict — you can only import packages listed in `package.json`).

```bash
pnpm dev            # next dev (port 3000)
pnpm dev:prod       # next dev -p 3100 (use this one; e2e and .claude/launch.json expect 3100)
pnpm build          # next build — stop the dev server first
pnpm start          # serves the production build
pnpm lint           # eslint
pnpm format <paths>   # prettier --write on the files you changed

pnpm test               # vitest unit tests (tests/unit)
pnpm test:watch     # vitest in watch mode
pnpm test:e2e       # Playwright (tests/e2e); needs the server running on :3100
pnpm test:db         # real-database tests (tests/db) on the Neon "test" branch; needs .env.test.local
pnpm dev:testdb       # dev server on :3101 using the "test" branch (stop the :3100 server first)
pnpm test:e2e:testdb  # Playwright against :3101 with the test-only admin from .env.test.local
pnpm e2e:setup      # creates the E2E test branches in the database

pnpm db:generate    # prisma generate into prisma/generated/ (also runs on install)
pnpm db:validate    # prisma validate
pnpm exec prisma migrate dev --name <change>   # new migration after editing schema.prisma
pnpm exec prisma db seed     # re-run the seed (upserts)
pnpm exec prisma studio      # browse the database
pnpm psgc:import    # import Philippine address data
```

The Prisma client is generated into `prisma/generated/` (gitignored), not `node_modules` — a fresh clone gets it from `pnpm install`; run `pnpm db:generate` after pulling schema changes.

Verify a change with `pnpm test`, `pnpm exec tsc --noEmit`, `pnpm lint`, and by using the page on port 3100.

## Common Abbreviations

- RBAC: Role-Based Access Control
- CRUD: Create, Read, Update, Delete
- PSGC: Philippine Standard Geographic Code (address data)
- ERD: Entity Relationship Diagram
- COD: Cash on delivery
- DB: Database
- UI: User Interface

## Theme

Colours and fonts live in [app/globals.css](app/globals.css) as shadcn tokens (`--primary`, `--destructive`, `--muted-foreground`, …) plus brand tokens (`--brand-ink`, `--brand-accent`, `--brand-muted`) and fonts (`font-display` = Oswald, `font-sans` = Inter).

To change the theme (e.g. after the client picks colours):

1. Change the token values in `app/globals.css` (`:root`).
2. Components pick it up automatically — they use classes like `bg-primary` and `text-brand-ink`, never hex codes.
3. Add a shadcn component with `pnpm dlx shadcn@latest add <component>`; it uses the same tokens.

Older prototype screens still contain hex colours; switch them to tokens when you work on them.

## Folder Structure

Follows the team's Next.js 16 template. Where we differ, it's on purpose — see the notes under the tree.

```text
└── freshmart-production/
    ├── app/                                    # Next.js App
    │   ├── (auth)/                             # Authentication route group: login, sign-up, verify, forgot/reset (customer, internal/, rider/)
    │   ├── (shop)/                             # Customer storefront route group (no URL prefix)
    │   │   └── _components/                    # Local components for the storefront
    │   ├── internal/                           # Back office — real folder → /internal/... (protected)
    │   │   ├── _components/                    # Local components shared by back-office routes (sidebar, layout)
    │   │   ├── admin/                          # Users, roles, permissions, actions, branches, settings, audit
    │   │   ├── platform/                       # Super Admin screens (LAP IT)
    │   │   └── <FOLDER_NAME>/                  # Any module route (plural names), with its own _components/
    │   ├── rider/                              # Rider app — real folder → /rider/... (protected)
    │   │   └── _components/                    # Local components for the rider app
    │   ├── api/                                # API routes (we use these instead of Server Actions)
    │   │   ├── auth/                           # Better Auth catch-all handler
    │   │   ├── admin/                          # Permission-guarded back-office APIs
    │   │   └── register/                       # Customer sign-up
    │   ├── unauthorized/                       # Redirect target when a permission check fails
    │   ├── globals.css                         # Global styles + theme tokens
    │   └── layout.tsx                          # Root layout
    ├── components/                             # Root/global components (used by more than one route)
    │   ├── auth/                               # Login/sign-up/reset forms and card
    │   ├── data-table/                         # Data table components
    │   ├── delivery/                           # Delivery parts shared by back office and rider app
    │   ├── email/                              # React Email templates
    │   ├── forms/                              # Custom form components (InputField, SelectField, FormDialog, …)
    │   ├── providers/                          # Provider components (TanStack Query)
    │   ├── rbac/                               # Role-Based Access Control components (StaffGuard)
    │   ├── shopper/                            # Storefront parts shared by (shop), (auth) and internal POS
    │   ├── ui/                                 # shadcn UI components
    │   └── page-header.tsx                     # Back-office title block
    ├── constants/                              # Constant values: routes, query keys, flags, auth rate limits
    ├── contexts/                               # Custom contexts — prototype localStorage store (legacy, don't extend)
    ├── docs/                                   # Spec, tech stack, checklists, presenter guide, superpowers specs/plans
    ├── hooks/                                  # Custom hooks: createCrudHooks, useFormDialog, use<Entities>
    ├── lib/                                    # Custom libraries/utilities: auth, RBAC, http/api client, env, email
    ├── prisma/                                 # Prisma related
    │   ├── generated/                          # Prisma client generated files (gitignored — run pnpm db:generate)
    │   ├── helper/                             # Prisma helper queries (the only place with Prisma calls)
    │   ├── migrations/                         # Migration history
    │   ├── schema.prisma                       # Prisma schema (full ERD, ~60 tables)
    │   └── seed.ts                             # Seed script (+ seed-data.ts, psgc-data.ts, load-env.ts)
    ├── public/                                 # Public folder
    │   └── images/                             # Image assets: logos, photos/
    ├── schema/                                 # Zod schemas (shared by forms and API)
    ├── scripts/                                # Custom scripts: e2e-setup.ts, psgc-import.ts
    ├── services/                               # Business rules + transactions, one file or folder per module
    ├── tests/                                  # unit/ (Vitest), e2e/ (Playwright)
    ├── types/                                  # Custom types
    ├── proxy.ts                                # Next.js proxy (middleware) — optimistic login check per route kind
    ├── CLAUDE.md                               # Guide for Claude Code (rules, helpers, recipe)
    └── PROJECT-ARCHITECTURE.md                 # Layers, auth, RBAC, data model, migration status
```

**Rules for where files go**

- A component used by one route lives in that route's `_components/` folder (kebab-case file, no leading underscore on the file).
- A component used by two or more routes moves up to `components/`.
- One-off scripts go in `scripts/`, not `prisma/`. Images go in `public/images/`.

**Differences from the template (on purpose)**

| Template | Here | Why |
| --- | --- | --- |
| `actions/`, `hooks/safe-actions/` | `app/api/` + `services/` + `prisma/helper/` | We use API routes, not Server Actions |
| `app/(protected)/` | `app/internal/`, `app/rider/` | Supervisor decision (Dec 5): real folders so the URLs show the app |
| `app/examples/`, `styles/`, `public/fonts`, `public/misc` | not used | Fonts load through `next/font`; no extra styles or examples yet |

## Coding Patterns & Conventions

The full guide, with examples and the step-by-step recipe for a new module, is in [CLAUDE.md](CLAUDE.md). The short version:

### Request flow (API routes, no server actions)

`schema/` (Zod) → `app/api/.../route.ts` (`withApi` + `requirePermission` + `parse`) → `services/` (rules) → `prisma/helper/` (queries) → database. Client screens call the API through hooks in `hooks/` (TanStack Query). We use API routes only so a future mobile app can use the same API.

### Shared helpers first

Before writing a hook, dialog, page header or list screen, use the shared helpers: `createCrudHooks`, `useFormDialog`, `FormDialog`, `PageHeader`, the data table and the form fields. Don't copy repeated code between modules. See "Shared CRUD helpers" in CLAUDE.md.

### Styling

Use shadcn theme tokens — no hex colours in components. `className` for layout (grid, flex, gap, spacing) is fine.

### App Router Pages & Props

- Server page components use `<Entity>Page` / `<Entities>Page`, matching the route, e.g. `/internal/admin/branches` → `BranchesPage`.
- The list screen's client component is `<Entities>Manager`, e.g. `BranchesManager`.
- Route-only components go in a `_components/` folder next to the route; routes are plural where possible.

### File Naming

- kebab-case file names, e.g. `branch-form.tsx`
- Form files use `-form`, e.g. `branch-form.tsx`; form field files use `-field`, e.g. `input-field.tsx`; provider files use `-provider`
- Table columns go in `_components/columns.tsx`

### Components

- Forms `<Entity>Form` (e.g. `BranchForm`), fields `<Name>Field` with `<Name>FieldProps`, providers `<Name>Provider`

### Services, Helpers & Hooks

- Services: `list<Entities>`, `create<Entity>`, `update<Entity>` — take the acting user first
- Prisma helpers: `find…`, `count…`, `insert…`, `update…Row`
- Hooks: `use<Entities>`, `useCreate<Entity>`, `useUpdate<Entity>` (made with `createCrudHooks`)

### Event Handlers

- Handler props use `on<Event>`, e.g. `onSubmit`, `onClose`
- Implementations use `handle<Event>`, e.g. `handleSubmit`

### Constants & Enums

- `UPPER_SNAKE_CASE`, e.g. `MAX_FILE_SIZE`

### Schema (Zod)

- Create schema `<entity>Schema` (e.g. `branchSchema`) → type `<Entity>Input`
- Edit schema `update<Entity>Schema` → type `Update<Entity>Input`
- Shared pieces (e.g. `idSchema`, `emailSchema`) live in `schema/access.ts` and `schema/auth.ts`

### Booleans

- Prefix with `is`, `has`, `should` or `can`, e.g. `isOpen`, `isSaving`, `canEdit`

### Formatting

Prettier (`.prettierrc`): semicolons, single quotes (double quotes in JSX), 140 print width, trailing commas. Run `pnpm format <paths>` on the files you change.
