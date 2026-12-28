# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Production build of the Meat Shop delivery and ordering platform (client: Jovanne's Meat Shop, built by LAP I.T. Solutions). Specs and decisions live in `docs/` (`TECH-STACK.md`, `PHASE-0-CHECKLIST.md`, `superpowers/specs|plans/`). Node 22.x. Read [PROJECT-ARCHITECTURE.md](PROJECT-ARCHITECTURE.md) for layer boundaries, the data model, business rules and what is still prototype.

> **REMINDER — shared helpers first.** Before writing any hook, dialog, page header or list screen, check [Shared CRUD helpers](#shared-crud-helpers--use-these-dont-copy) below and use them. Do not copy repeated code (`useQuery`/`useMutation` boilerplate, `Dialog` + title markup, open/edit state, the Oswald title block) from another module. If the same code shows up a second time, turn it into a small shared helper and list it in that section. **No hex colours in components** — use theme tokens (see Conventions → Styling).

## Commands

Package manager is **pnpm** (`packageManager` in `package.json`; installs are strict — you can only import packages listed in `package.json`).

```bash
pnpm dev            # next dev (port 3000)
pnpm dev:prod       # next dev -p 3100 (what e2e and .claude/launch.json use)
pnpm build          # next build
pnpm start          # serves the production build
pnpm lint           # eslint
pnpm format <paths>   # prettier --write on the given files

pnpm test               # vitest run (tests/unit/**/*.test.ts)
pnpm exec vitest run tests/unit/branches.test.ts   # one test file
pnpm exec vitest run -t "name"                     # one test by name
pnpm test:e2e       # Playwright; needs a server already running on :3100 (no webServer configured)
pnpm e2e:setup      # creates the two E2E test branches in the DB named by .env.local

pnpm db:generate    # prisma generate (also runs on postinstall)
pnpm db:validate    # prisma validate
pnpm exec prisma migrate dev # new migration from schema.prisma — touches the real dev DB, ask first
pnpm exec prisma db seed     # tsx prisma/seed.ts — upserts reference data, safe to re-run
pnpm psgc:import    # imports Philippine address data
```

Env: copy `.env.example` to `.env.local`. [lib/env.ts](lib/env.ts) validates it with Zod (extra rules when `NODE_ENV=production`). Seed, e2e and `migrate` all write to whatever database `.env.local` points at (the Neon dev DB) — check it before running them.

Verification is `pnpm test`, `pnpm exec tsc --noEmit` (ignore errors under `.next/`), `pnpm lint`, and driving the affected page on port 3100. **Do not run `next build` or delete `.next` while the 3100 dev server is running** — stop it first.

## Architecture

- Next.js 16 App Router + React 19
- Prisma 7 (PostgreSQL on Neon via the `pg` driver adapter)
- Better Auth (email + password, required email verification, Argon2id)
- **API routes** (no server actions — a mobile app will use the same API later)
- TanStack Query (client data) + TanStack Table
- React Hook Form + Zod 4
- shadcn/ui + Tailwind v4
- React Email + Resend

### Two codebases in one tree (important)

The repo started as a localStorage **prototype demo** and is being moved page by page to the real database.

- **Prototype/legacy:** [contexts/store.tsx](contexts/store.tsx) (+ `lib/seed.ts`, `lib/logic.ts`, `lib/platform.ts`, `types/index.ts`) keeps a shared data set in `localStorage`. **Its demo records were removed (Dec 8)**: it now starts empty except the demo login, roles, settings and platform switches, so un-migrated screens show empty states (shop pages show "not open yet", delivery pages "No branch data yet" via `requiresBranch`). Never add fake records back — move the module to the database instead. Most of `app/(shop)`, `app/rider`, `components/shopper/*`, most `app/internal/*` pages, and the Super Admin screens (`app/platform/*`) still read from it. `docs/PRESENTER_GUIDE.md` and `start-demo.bat` belong to the old demo and are out of date.
- **Real (database-backed):** auth, the Admin access screens (`app/internal/admin/{users,roles,permissions,actions}`) and `app/internal/admin/branches`. Move a prototype page by following that pattern — never by extending the store.

### Request flow / auth

- [proxy.ts](proxy.ts) is the Next.js 16 proxy (middleware). It is only an optimistic cookie check: `classifyPath` in [lib/route-access.ts](lib/route-access.ts) sorts each path into `public | customer | staff | rider | api-admin` and sends signed-out users to `loginFor(path)` ([constants/routes.ts](constants/routes.ts)). **New top-level staff/customer route segments must be added to the lists in `lib/route-access.ts`.**
- Better Auth: server in [lib/auth/auth.ts](lib/auth/auth.ts), client in [lib/auth-client.ts](lib/auth-client.ts), route `app/api/auth/[...all]`. Google sign-in is kept in code but off behind `GOOGLE_SIGNIN_ENABLED`.
- Real checks happen on the server: `requireInternal()` / `requireCustomer()` / `requireUser()` in [lib/auth/session.ts](lib/auth/session.ts) return a `SessionUser`; `requirePermission(module, action)` in [lib/rbac/can.ts](lib/rbac/can.ts) guards every admin API.

### Where code goes (routes)

- `app/internal/*` — back office, a **real folder** (URL `/internal/...`). New staff modules go here.
- `app/rider/*` — rider portal (`/rider/...`). Rider-only modules (e.g. rider remittance) go here.
- `app/(shop)/*` — customer storefront, no URL prefix.
- `app/(auth)/*` — login pages, outside the guarded layouts: customer `/login` `/sign-up`; staff `/internal/login`; rider `/rider/login` (riders cannot sign up — admins create them). Each has its own forgot/reset pages.
- `app/api/admin/*` — permission-guarded APIs for the back office.
- **Folder standard:** follow the template tree in [README.md § Folder Structure](README.md#folder-structure). In short:
  - Components used by one route go in that route's `_components/` folder, as kebab-case files with no leading `_` on the file name.
  - Components used by 2+ routes go in `components/`. RBAC components go in `components/rbac/`.
  - Contexts go in `contexts/`, one-off scripts in `scripts/`, images in `public/images/`.
  - Never add `actions/`, because we use API routes.
- Wording: **"Login"** (buttons) / "log in" (sentences) and **"Sign up"** only — never "sign in" or "register". "Sign in with Google" keeps Google's wording. Say "Order Desk"/"Order Management", never "POS".

### API routes — the layered pattern

Every real feature has these layers, and the split is deliberate:

1. **Schema** `schema/<entity>.ts` — Zod, shared by the client form and the API.
2. **Route** `app/api/admin/<entities>/route.ts` (+ `[id]/route.ts`) — thin: wrap in `withApi`, call `requirePermission`, `parse` the body with the schema, call the service, return `Response.json`. No business rules here.
3. **Service** `services/<entity>.ts` (or `services/<area>/`) — business rules. Takes the acting `SessionUser` first. Throws `HttpError` for expected failures.
4. **Prisma helper** `prisma/helper/<entity>.ts` — the only place with Prisma queries. Each function takes `db: Db = prisma` so services can pass a transaction.
5. **Hook** `hooks/use-<entities>.ts` — made with `createCrudHooks` (see [Shared CRUD helpers](#shared-crud-helpers--use-these-dont-copy)), keys from [constants/query-keys.ts](constants/query-keys.ts). Mutations refresh every list they change (`alsoRefresh`).

Reference module: **Branches** — [schema/branch.ts](schema/branch.ts) → [app/api/admin/branches/route.ts](app/api/admin/branches/route.ts) → [services/branches.ts](services/branches.ts) → [prisma/helper/branch.ts](prisma/helper/branch.ts) → [hooks/use-branches.ts](hooks/use-branches.ts).

Server pages call services directly (no HTTP round trip); client components go through the hooks.

**Error envelope.** Services and routes throw; `withApi` ([lib/http.ts](lib/http.ts)) turns that into JSON:

```ts
// HttpError(status, code, message?, fields?)  →  { error: code, message, fields }  with that status
// ZodError                                    →  { error: 'VALIDATION', fields }   400
// anything else                               →  { error: 'INTERNAL' }             500 (logged)
```

`fields` is `Record<field, string[]>` — use it for per-field failures (e.g. duplicate code → 409 `DUPLICATE` with `{ code: ['Already exists'] }`). On the client, `apiFetch` ([lib/api-client.ts](lib/api-client.ts)) throws `ApiError` with the same fields, `applyApiError` ([lib/form-errors.ts](lib/form-errors.ts)) puts them on the form, and `errorMessage` gives a safe message for anything else. Helpers `forbidden`, `notFound`, `isUniqueViolation` live in [services/access/shared.ts](services/access/shared.ts).

### Forms

One schema and one form component serve add and edit; `isCreate`/`branch ? … : …` drives defaults, title and button text.

- **Modal forms** (the default for master data) — [app/internal/admin/branches/\_components/branch-form.tsx](app/internal/admin/branches/_components/branch-form.tsx) is the reference. The form component wraps its content in `FormDialog`; props are `isOpen`, the record or `null`, and `onClose` (straight from `useFormDialog`). The inner content is keyed by the record id, so each open starts fresh.
- `useForm({ resolver: zodResolver(<entity>Schema), defaultValues })` wrapped in `FormProvider`; fields are the context-reading components in [components/forms/](components/forms/) (`InputField`, `SelectField`, `CheckboxField`, `TextareaField`, laid out by `FieldShell`) — don't hand-roll `<Controller>` or style raw inputs.
- Submit: call the mutation hook; `onError` → `applyApiError(err, form.setError, FIELDS)` and show any leftover message in a `role="alert"` line. Loading state is the mutation's `isPending` fed into `LoadingButton`.
- If a field can be cleared on edit, the update schema turns `""` into `null` and the form submits the raw values (see `clearable` in `schema/branch.ts`).

### Page-level authorization

Server pages authorize before rendering: `const actor = await requireInternal()`, then `if (!(await can(actor, '<module>', 'read'))) redirect('/unauthorized')`, then load data and the other `can(...)` flags in one `Promise.all`, and pass `perms={{ create, update, … }}` to the client component. Hiding a button on the client only hides UI — the API's `requirePermission` and the service rules are the real check.

### RBAC

Data-driven: **Module × Action → Permission → Role** (`RolePermission`). Modules and actions are listed in [prisma/seed-data.ts](prisma/seed-data.ts) (`MODULES`, `ACTIONS`, `DEFAULT_ROLES`); the seed upserts them.

- `userType` (`super_admin`, `admin`, `branch_staff`, customer) must match the role's scope (`platform` / `all_branches` / `own_branch`) or `can()` denies.
- Limit branch staff to their branch with `canAccessBranch` / `branchWhere` ([lib/rbac/branch.ts](lib/rbac/branch.ts)). Shop-wide master data (branches) is all-branch admins only: `actorRank(actor) < SCOPE_RANK.all_branches` → 403.
- Actors can only grant permissions they hold and cannot manage roles wider than their own ([services/access/shared.ts](services/access/shared.ts)); the `theme` module is super-admin only.
- Plan limits (`plan_limits` table, e.g. `branches`) are enforced in the service, inside the same transaction as the write, after `lockPlanLimit` so parallel saves queue. No row = no limit.

### Data tables

Client-side only for now: `useDataTableClient` ([hooks/use-data-table-client.ts](hooks/use-data-table-client.ts)) over a fully loaded array, rendered with [components/data-table/](components/data-table/) (`DataTable`, `DataTableColumnHeader`, `DataTableSearch`, pagination). Put column definitions in `_components/columns.tsx` as a function that takes the row callbacks (see `branchColumns`).

### Database

[prisma/schema.prisma](prisma/schema.prisma) is the full ERD (~60 tables, idempotency keys). Ids are `uuid(7)` strings; business codes (e.g. branch `code`) are separate unique columns. No soft deletes — records that others refer to get a status instead (a branch is set to `closed`, never deleted). The client is generated into `prisma/generated` (gitignored; import types from there, not `@prisma/client`). The app connects with `DATABASE_URL` (pooled); migrations use `DIRECT_URL` (`prisma.config.ts` requires it only for migrate/db/studio). Schema changes go through `prisma migrate` (files in `prisma/migrations/`), not `db push`. The seed creates modules, actions, permissions, roles, feature flags, plan limits and the super admin from `SUPER_ADMIN_EMAIL/PASSWORD`.

## Conventions

Prettier ([.prettierrc](.prettierrc)): semicolons, single quotes (double quotes in JSX), 140 print width, trailing commas. Format the files you touch with `pnpm format <paths>`; don't reformat the whole repo inside an unrelated change.

Folders:

- `types/` — one global folder for shared types (e.g. `types/branch.ts`), not types next to components.
- `constants/` — routes, query keys, flags and other fixed values.
- `components/` — shared pieces only (forms fields, data table, shadcn in `components/ui/`). Components used by one route go in a `_components/` folder next to it.
- `docs/superpowers/specs|plans/` — design specs and plans.

Naming:

- Files kebab-case; suffixes `-form`, `-field`, `-manager` (the list screen's client component).
- Zod: `<entity>Schema` (create) and `update<Entity>Schema` (partial edit) → types `<Entity>Input`, `Update<Entity>Input`. Shared pieces like `idSchema` live in `schema/access.ts`.
- Services `list<Entities>`, `create<Entity>`, `update<Entity>`; Prisma helpers `find…`, `count…`, `insert…`, `update…Row`.
- Hooks `use<Entities>`, `useCreate<Entity>`, `useUpdate<Entity>`. Components `<Entity>Form`, `<Entities>Manager`.
- Handler props `on<Event>`, implementations `handle<Event>`. Constants `UPPER_SNAKE_CASE`. Booleans prefixed `is`/`has`/`should`/`can`.
- Imports: server code (routes, services, helpers) uses relative paths; client components use the `@/` alias.

**Comments are short and plain** — one line, a few everyday words, saying why rather than what. Skip the comment when the name already says it. Use `//!` for a warning and `//TODO:` for a todo.

Add shadcn primitives with `pnpm dlx shadcn@latest add <component>` rather than writing them by hand.

**Styling: no hex colours in components.** Colours come from the theme in [app/globals.css](app/globals.css), so a new client theme is a one-file change:

- Use shadcn tokens: `bg-primary`, `text-primary-foreground`, `text-muted-foreground`, `text-destructive`, `border-border`, … and brand tokens `text-brand-ink`, `text-brand-accent`, `text-brand-muted`. Fonts: `font-display` (Oswald titles), `font-sans`. On `h1`–`h4` write `font-display!` — the global heading font rule in `globals.css` sits outside Tailwind's layers and beats a plain utility (see `PageHeader`).
- Use component variants instead of overriding colours: a plain `<Button>` is already the brand red — don't add `bg-[#…]`. Use `variant="outline" | "ghost" | "destructive"` for the others.
- Need a colour that has no token? Add the token in `globals.css` (both `:root` and `@theme inline`), then use the class. Never `text-[#…]`, `bg-[#…]` or `style={{ color }}`.
- `className` for **layout** is normal with shadcn and fine: `grid`, `flex`, `gap-*`, `space-y-*`, `w-full`, `sm:grid-cols-2`, `text-right`, sizes.
- Older screens still have hex colours (prototype pages, Actions, Permissions, Roles); switch them to tokens when you touch them.

## Shared CRUD helpers — use these, don't copy

Every list/add/edit screen needs the same plumbing. It lives in these helpers; a module only writes what is different (its fields, columns and rules).

| Helper | Where | Replaces |
|---|---|---|
| `createCrudHooks<Row, CreateValues, UpdateValues?>({ queryKey, url, listField, alsoRefresh? })` → `{ useList, useCreate, useUpdate, useRemove }` | [hooks/create-crud-hooks.ts](hooks/create-crud-hooks.ts) | hand-written `useQuery` / `useMutation` / invalidate code |
| `useFormDialog<Row>()` → `{ isOpen, record, open, close }` | [hooks/use-form-dialog.ts](hooks/use-form-dialog.ts) | `useState` for open + editing; `open()` = add, `open(row)` = edit |
| `<FormDialog isOpen title onClose>` | [components/forms/form-dialog.tsx](components/forms/form-dialog.tsx) | `Dialog` + header + "Fields marked * are required." |
| `<PageHeader eyebrow title action description>` | [components/page-header.tsx](components/page-header.tsx) | the eyebrow + Oswald title + Add button block |
| `useDataTableClient` + `DataTable` + `DataTableSearch` | `hooks/`, `components/data-table/` | table state and markup |
| `InputField`, `SelectField`, `CheckboxField`, `TextareaField`, `LoadingButton` | [components/forms/](components/forms/) | raw inputs, `<Controller>`, error text |
| `<AddressFields>` + `<PinField>` with `addressFormSchema` | [components/forms/address-fields.tsx](components/forms/address-fields.tsx), [components/forms/pin-field.tsx](components/forms/pin-field.tsx) | region → barangay dropdowns, street, postal code and map pin |
| `<PasswordForm onDone?>` | [components/auth/password-form.tsx](components/auth/password-form.tsx) | change-password forms for a logged-in user |
| `<ProductThumb url>` | [components/product-thumb.tsx](components/product-thumb.tsx) | small product photo with a "no photo" box |
| `<FilterChips label options value onChange>` | [components/filter-chips.tsx](components/filter-chips.tsx) | a row of rounded filter buttons, one picked |
| `downloadCsv(filename, rows)` | [lib/download-csv.ts](lib/download-csv.ts) | the Blob + link + click code of an Export button |
| `usePages(list)` + `<PageBar pages noun extra?>` | [hooks/use-pages.ts](hooks/use-pages.ts), [components/page-bar.tsx](components/page-bar.tsx) | paging a loaded list that is not a DataTable: "Showing 1–10 of N", rows per page, numbered pages |
| `withApi`, `requirePermission`, `HttpError`, `applyApiError` | `lib/` | try/catch, auth checks and error mapping in routes and forms |

A whole hooks file is one call:

```ts
export const { useList: useBranches, useCreate: useCreateBranch, useUpdate: useUpdateBranch } = createCrudHooks<BranchRow, BranchValues>({
  queryKey: queryKeys.branches,
  url: '/api/admin/branches',
  listField: 'branches', // GET answers { branches: [...] }
  alsoRefresh: [queryKeys.users], // other lists that show branches
});
```

Rules for helpers (keeps them easy to follow):

- **One job each, small, obvious name.** You should be able to guess what it returns without opening it.
- **No option flags for a one-off case.** If one module needs something different, write that bit in the module instead of adding a flag to the helper.
- Add a helper when the same code appears in a **second** place, not before. Then list it in the table above in the same change.
- API routes stay explicit (`requirePermission` + `parse` + service call, ~15 lines) — the permission check must be visible in each route, so don't hide routes behind a generic route factory.

## Recipe: adding a CRUD module (master data)

Mirror **Branches** end to end; touching fewer of these usually means something is unguarded.

1. **Model** — add to `prisma/schema.prisma`, then `pnpm exec prisma migrate dev --name <change>` (ask first — it changes the dev DB).
2. **Permission** — add the module to `MODULES` in `prisma/seed-data.ts` and grant it in `DEFAULT_ROLES`; run `pnpm exec prisma db seed` (upserts, keeps data).
3. **Schema** — `schema/<entity>.ts` with `<entity>Schema` + `update<Entity>Schema` and their types; row type in `types/<entity>.ts`.
4. **Prisma helper** — `prisma/helper/<entity>.ts`.
5. **Service** — `services/<entity>.ts` with the rules (scope, limits, duplicates → `HttpError`).
6. **API** — `app/api/admin/<entities>/route.ts` (GET, POST) and `[id]/route.ts` (PATCH; `idSchema.parse` the id).
7. **Hooks** — `hooks/use-<entities>.ts`: one `createCrudHooks` call + a key in `constants/query-keys.ts`.
8. **UI** — `app/internal/<area>/<entities>/page.tsx` (server, authorizes) + `_components/{<entities>-manager,columns,<entity>-form}.tsx`, built from `PageHeader`, `useFormDialog`, `FormDialog` and the data table — see the helpers section; don't copy markup from another module.
9. **Tests** — `tests/unit/<entities>.test.ts`: schema rules and service rules with Prisma mocked (see `tests/unit/branches.test.ts`).
10. **Nav** — the sidebar item is in [app/internal/\_components/sidebar.tsx](app/internal/_components/sidebar.tsx). Add the page's rule to [lib/rbac/staff-nav.ts](lib/rbac/staff-nav.ts) (the same check as its `page.tsx`), or the link stays hidden. If the page sits under a prototype module switch (`MODULES[].paths` in `lib/platform.ts`), take its path out.

## Gotchas

- The Prisma client is a singleton in [lib/db.ts](lib/db.ts) — never `new PrismaClient()`.
- Multi-step writes (check then write) go in `prisma.$transaction(async (tx) => …)` and pass `tx` to the helpers.
- Passwords go through Better Auth (stored on the `Account` row), never on `User`. User creation helpers are in `lib/auth/create-user.ts`.
- Some `.next/dev/types` tsc errors are stale generated files — ignore them.
- On Windows the running dev server locks files: stop it before `git mv` of folders. Don't switch git branches while it runs (both project folders share one `.git`).
- Super Admin screens and module switches (`app/platform/*`, `lib/platform.ts`) are still the localStorage demo — changes there save only in that browser.
- Test emails/data go to the Neon dev DB; e2e tests create `e2e-...@example.test` users and `E2E*` roles and leave some rows behind.
- Test locally, not on Vercel's free tier (CPU limits).

## Shared helpers worth knowing before writing your own

- `withApi`, `HttpError` ([lib/http.ts](lib/http.ts)) — route wrapper and expected-error type.
- `apiFetch`, `ApiError`, `errorMessage` ([lib/api-client.ts](lib/api-client.ts)) — the only way client code calls the API.
- `applyApiError` ([lib/form-errors.ts](lib/form-errors.ts)) — API field errors → form fields.
- `can`, `requirePermission` ([lib/rbac/can.ts](lib/rbac/can.ts)); `canAccessBranch`, `branchWhere` ([lib/rbac/branch.ts](lib/rbac/branch.ts)).
- `actorRank`, `SCOPE_RANK`, `forbidden`, `notFound`, `isUniqueViolation` ([services/access/shared.ts](services/access/shared.ts)).
- `LOGIN`, `HOME`, `loginFor`, `landingFor` ([constants/routes.ts](constants/routes.ts)).
- Email: React Email templates in `components/email/`, sent through `lib/email/send.ts` (Resend). The "from" address must be on a verified domain.

## Superpowers plugin in this repo

The plugin is enabled at user scope and its bootstrap claims skills are mandatory. These instructions take precedence; this section is the deliberate scoping.

- **Use** `brainstorming` and `writing-plans` before any new module or non-trivial feature (the CRUD recipe spans ~10 files), `systematic-debugging` before proposing any bug fix, `test-driven-development` for service and schema rules (Vitest exists), and `receiving-code-review` / `dispatching-parallel-agents` as they come up.
- **Skip** `using-git-worktrees` (worktrees contend over the single shared Neon dev DB, the generated Prisma client and the 3100 dev server) and per-task commits — commit only when the user approves.
- **Adapt** `verification-before-completion` — evidence before claiming success: `pnpm test`, `pnpm exec tsc --noEmit`, `pnpm lint`, and driving the affected page on 3100. Report failures with their output.
