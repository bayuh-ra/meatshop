# Build Report and Phased Plan — Meat Shop Platform (Production)

**Date:** 2026-12-02 · **For:** supervisor approval (step 1 of "How to work")
**Based on:** `docs/TECH-STACK.md` v2 and the ERD v2 (61 tables, 35 enums)

---

## 1. What exists today

The repo is a **front-end demo**. It has every screen, but no server, database or real login.

| Area | Today | Gap to the spec |
|---|---|---|
| Data storage | Browser `localStorage` through `src/lib/store.tsx`; demo data in `src/lib/seed.ts` | No database. Prisma + Neon to be added |
| Schema | TypeScript types in `src/lib/types.ts` | To be rewritten as `prisma/schema.prisma` from the ERD |
| API | None (all logic runs in the browser) | Route handlers and server actions needed for everything |
| Authentication | Demo only: pick a user from a list. Shopper passwords are stored as plain text in the browser | Real email + password login (Phase 0) |
| Google sign-in | Demo button and screens in `src/components/shopper/AuthScreens.tsx` and `AccountPages.tsx` | **Disable** (keep the code, hide it behind `GOOGLE_SIGNIN_ENABLED=false`) |
| Route protection | None (no `proxy.ts` / `middleware.ts`) | Add `proxy.ts` + server-side `can()` checks |
| Permissions | `Role.permissions` is an array of strings like `"orders.view"` (the "allowedActions array") | Replace with Module + Action + Permission + RolePermission tables |
| Branches | `Branch.cityId` + free-text address + lat/lng | Drop `city`; link to an `addresses` row |
| Products and prices | One `Product` with one `basePrice` for all branches; optional price lists (switched off) | Item master + `branch_products` (price, availability per branch) |
| Categories | One category + one optional sub-category per product (2 levels) | Unlimited nesting + many categories per product |
| Stock | Ledger of movements per branch; receiving lines have an optional expiry date, but stock is not tracked by batch | `inventory_batches` with expiry; expired stock not sellable |
| Discounts | Vouchers only (switched off) | Per-branch-product discounts, stackable/exclusive |
| Senior Citizen / PWD | None | New |
| Addresses | Free text + map pin | PSGC dropdowns + 4-digit postal code + map pin |
| Orders | No idempotency key; refunds tracked as a number on the order | Idempotency key; refunds to wallet; order snapshots |
| Wallet | A `storeCredit` number on the customer | `wallets` + append-only `wallet_transactions` |
| Payments | Simulated | PayMongo Payment Intents + webhooks |
| Receipt | 80mm "Receipt" print in the order page | Relabel as order confirmation; invoice flag OFF |
| Theme | Brand colors hard-coded about **877 times** in Tailwind classes | Move to CSS variables so the platform admin can change them |
| Support | Support chat (switched off) | Email help desk |
| Maps | Leaflet + OpenStreetMap | Kept |

**What already meets the spec:** the screens and flows (storefront, order desk, rider app, inventory, admin), Zod (installed), Leaflet maps, TanStack Query, the meat features (per-kg pricing, actual weight at packing, cuts, cold chain).

**What conflicts:** the browser data store (all of it moves to the server), Google sign-in, the permission string array, `Branch.cityId`, one price per product, single category per product, hard-coded colors.

**Existing data to migrate:** none. The demo has no real customer data, so there is no production data migration. The demo seed is replaced by a production seed (modules, actions, roles, platform admin, PSGC, sample catalog for staging only).

---

## 2. How the build is organized

1. **New branch `feature/production`** in a separate folder (git worktree), so the demo keeps running on port 3000 while production is built.
2. **Reuse the demo's screens.** Each phase replaces the browser data store with server data for its module.
3. **One phase at a time.** Each phase ends with a summary, a test checklist and approval.
4. **Prisma migrations** are shown before running when they drop, rename or move data. Never destructive on production.

---

## 3. Phases (supervisor's order)

| # | Phase | Main work | Estimate |
|---|---|---|---|
| 0 | **Authentication + authorization** | Prisma + Neon setup; Better Auth (email + password, Argon2id); customer registration; staff accounts; forgot password; rate limits; Module/Action/Permission/Role tables; `can()`; `proxy.ts`; admin screens for users, roles, actions, permissions; disable Google sign-in (code kept); tests | 1.5–2 weeks |
| — | **Stop for approval** | | |
| 1 | Branches | `branches` + `addresses` link; branch admin screens | 2–3 days |
| 2 | Item master + branch listings + categories | `products`, `product_images`, `branch_products`, nested `categories`, `product_categories`, cuts; "Add to branches"; per-branch overview; storefront visibility | 1.5 weeks |
| 3 | Discounts | `discounts`, pricing function, admin preview, statuses, storefront display, unit tests | 1 week |
| 4 | Senior Citizen / PWD | Programs, history, ID applications (encrypted), usage per period, checkout toggle, report + CSV, tests | 1–1.5 weeks |
| 5 | Inventory with expiry | Batches, ledger, receiving, counts, statuses incl. Expired column, low-stock alerts | 1 week |
| 6 | Addresses | PSGC seed, cascading dropdowns, map pin, current location | 4–5 days |
| 7 | Orders, payments, wallet, refunds | Checkout with idempotency, PayMongo intents + webhooks, wallet ledger, refunds to wallet, order desk + rider portal on real data | 2.5–3 weeks |
| 8 | Emails + invoice flag | React Email templates, email log, `SALES_INVOICE_ENABLED=false` | 3–4 days |
| 9 | Theme | Replace hard-coded colors with CSS variables; platform-admin theme editor; light default | 1 week |
| 10 | Support | Support form → email + ticket record | 1–2 days |
| 11 | Reliability | Pooling, cold starts, N+1, indexes, images, PSGC speed; written report | 3–4 days |

**Total estimate: about 14–17 weeks for one developer.**

**Timeline risk:** the client proposal plans core development by **Jan 10, 2027** (mid-development) and go-live in the **4th week of March 2027**. The supervisor's spec adds features that are not in the proposal (see TECH-STACK section 16). At this estimate, go-live moves to about **April 2027** unless some phases are moved after go-live. The supervisor and boss should decide which phases come first.

---

## 4. Phase 0 in detail

| Step | Work |
|---|---|
| 0.1 | Create `feature/production` worktree. Install Prisma, Better Auth, `@node-rs/argon2`, React Hook Form, `@hookform/resolvers`, React Email, Vitest, Playwright |
| 0.2 | `src/env.ts` (Zod-validated env vars); `prisma/schema.prisma` with the Phase 0 tables: `users`, `sessions`, `accounts`, `verifications`, `rate_limits`, `modules`, `actions`, `permissions`, `roles`, `role_permissions`, `customers`, plus `branches` and `addresses` (needed for staff branch scoping) |
| 0.3 | Better Auth: email + password only, Argon2id hashing, database sessions, httpOnly cookies, session expiry, logout, rate limits |
| 0.4 | Customer registration (email, password, first name, last name, PH mobile); login; logout; forgot/reset password (single-use, expiring token; email sent with React Email, printed to the console in local development) |
| 0.5 | Seed: 14 modules (+ proposed 5), 4 CRUD actions, default roles, one platform admin from env vars |
| 0.6 | `can(user, module, action)`, `scopeBranch(user, branchId)`, `proxy.ts` route protection; every admin API checks `can()` |
| 0.7 | Admin screens (React Hook Form + Zod): internal users, roles, actions, permissions |
| 0.8 | Disable Google sign-in with `GOOGLE_SIGNIN_ENABLED=false`; keep the code |
| 0.9 | Tests: Vitest for `can()` and branch scope; Playwright for "customer blocked from admin pages and APIs" and "staff blocked from other branches"; manual test checklist |
| 0.10 | Summary + checklist → **stop for approval** |

---

## 5. Needed before Phase 0 starts

| Item | Who | Notes |
|---|---|---|
| Supervisor approval of this plan, TECH-STACK v2 and the ERD v2 | Supervisor | Including the open questions in TECH-STACK section 18 |
| Neon account and project (region: AWS Singapore) | Hannah / LAP | Copy the **pooled** and **direct** connection strings into `.env.local`. Never paste them into chat or commit them |
| Email sending for password reset | LAP | Resend API key (or Hostinger SMTP). Not needed for local development (emails print to the console) |
| Hostinger plan | LAP | Only needed for the first staging deploy, not for Phase 0 coding |
