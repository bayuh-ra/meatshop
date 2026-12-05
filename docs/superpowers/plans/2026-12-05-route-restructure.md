# Route Restructure (`/internal`, `/rider`, "sign in") Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Staff pages live under `/internal`, riders under `/rider`, each with its own sign-in/forgot/reset pages, and "sign in / sign up" is the only wording.

**Architecture:** Pure moves with `git mv`, plus one small routing module (`constants/routes.ts`) that the proxy, the server guard and links use for sign-in paths. `lib/route-access.ts` learns the new prefixes and the public auth pages inside them.

**Tech Stack:** Next.js 16 App Router, Better Auth, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-05-route-restructure-design.md`

## Global Constraints

- `app/internal/` is a real folder (URL `/internal/...`), never a `(group)`.
- Sign-in pages live in `app/(auth)/` so they are outside the guarded `internal/` and `rider/` layouts.
- URLs: customer `/sign-in`, `/sign-up`, `/sign-up/profile`, `/forgot-password`, `/reset-password`, `/email-verified`; staff `/internal/sign-in`, `/internal/forgot-password`, `/internal/reset-password`; rider `/rider/sign-in`, `/rider/forgot-password`, `/rider/reset-password`.
- No redirects from old URLs. No new pages beyond the staff/rider forgot/reset copies. No UI redesign.
- Words: "Sign in", "Sign up" (never "Login", "Log in", "Register" in UI text touched by this change).

## Review Focus

1. A signed-out visitor to `/rider/jobs/x` must land on `/rider/sign-in?next=…`, not the staff sign-in.
2. `/internal/sign-in`, `/rider/sign-in` and their forgot/reset pages must be reachable signed out (no redirect loop).
3. `/internalx` and `/riders` must stay public (whole-segment match).
4. Staff "Forgot password" email link must land on `/internal/reset-password`, rider's on `/rider/reset-password`.
5. After staff sign-in, default landing is `/internal/dashboard` (and `?next=` still honoured).

Tests for 1–3 and 5's default are in Task 1; 4 and 5 are checked in Task 4.

---

### Task 1: Routing rules (`constants/routes.ts`, `lib/route-access.ts`, proxy, guard)

**Files:**
- Create: `constants/routes.ts`
- Modify: `lib/route-access.ts`, `proxy.ts`, `components/auth/staff-guard.tsx`
- Test: `tests/unit/route-access.test.ts`, `tests/unit/proxy-matcher.test.ts`

**Interfaces:**
- Produces:
  - `SIGN_IN = { customer: "/sign-in", staff: "/internal/sign-in", rider: "/rider/sign-in" } as const`
  - `HOME = { staff: "/internal/dashboard", rider: "/rider" } as const`
  - `signInFor(path: string): string` — `/rider…` → rider, `/internal…` → staff, else customer.
  - `type RouteKind = "public" | "customer" | "staff" | "rider" | "api-admin"`; `classifyPath(pathname)`.

- [ ] **Step 1: Rewrite the tests** in `tests/unit/route-access.test.ts`:
  - public: `/`, `/products/pork-belly`, `/sign-in`, `/sign-up`, `/internal/sign-in`, `/internal/forgot-password`, `/internal/reset-password`, `/rider/sign-in`, `/rider/forgot-password`, `/rider/reset-password`, `/internalx`, `/riders`, `/accounting`, `/api/administrator`.
  - customer: `/account`, `/my-orders`, `/checkout`, `/credits`.
  - staff: `/internal`, `/internal/dashboard`, `/internal/orders/abc`, `/internal/admin/users`, `/internal/platform`.
  - rider: `/rider`, `/rider/jobs/x`, `/rider/profile`.
  - old staff paths are now public (no route): `/dashboard`, `/admin/users`.
  - `signInFor("/rider/jobs/x") === "/rider/sign-in"`, `signInFor("/internal/orders") === "/internal/sign-in"`, `signInFor("/account") === "/sign-in"`.
  - In `proxy-matcher.test.ts` replace `/dashboard`, `/admin/jpg` with `/internal/dashboard`, `/internal/admin/jpg`.
- [ ] **Step 2: Run** `npx vitest run tests/unit/route-access.test.ts` — FAIL.
- [ ] **Step 3: Implement.** `classifyPath`: first segment `internal` → staff, `rider` → rider, unless second segment is `sign-in | forgot-password | reset-password` → public. Proxy: redirect signed-out `staff | rider | customer` to `signInFor(pathname)?next=…`. `StaffGuard`: 401 → `signInFor(path)?next=…` (default path `HOME.staff`).
- [ ] **Step 4: Run** `npm test` — PASS (fix `http.test.ts` only if it asserts `/login`).
- [ ] **Step 5: Commit** `refactor(routes): /internal and /rider routing rules`.

### Task 2: Move staff pages to `app/internal/`

**Files:** `git mv app/(protected) app/internal` (all children incl. `_components`). Update every import of `@/app/(protected)/` → `@/app/internal/`, and every staff link/redirect: `/dashboard`, `/orders`, `/inventory`, `/catalog`, `/customers`, `/delivery`, `/reports`, `/admin`, `/platform`, `/staff`, `/support`, `/promotions`, `/purchasing` → `/internal/...` (strings, template literals, `router.push/replace`, `redirect()`, `href`). Customer `/my-orders` and shop `/products` are NOT staff paths — leave them.

- [ ] **Step 1:** Move and update. Use `grep -rnE "['\"\`]/(dashboard|orders|inventory|catalog|customers|delivery|reports|admin|platform|staff|support|promotions|purchasing)([/?'\"\`]|$)" app components lib hooks context constants services` to find links; check each is a staff link before changing.
- [ ] **Step 2: Verify** `npx tsc --noEmit` clean; the grep above returns only non-staff hits (e.g. `/api/admin`); `npm test` passes.
- [ ] **Step 3: Commit** `refactor(routes): move back office to /internal`.

### Task 3: Auth pages — one word, staff and rider sign-in

**Files:**
- `git mv app/(auth)/signin app/(auth)/sign-in`, `signup` → `sign-up`.
- `git mv app/(auth)/login/page.tsx app/(auth)/internal/sign-in/page.tsx`; delete empty `app/(auth)/rider/signin`, `app/(auth)/login`.
- `git mv app/rider/signin/page.tsx app/(auth)/rider/sign-in/page.tsx`.
- Create `app/(auth)/internal/forgot-password/page.tsx`, `internal/reset-password/page.tsx`, `rider/forgot-password/page.tsx`, `rider/reset-password/page.tsx` reusing `ForgotPasswordForm` / `ResetPasswordForm`.
- Modify `ForgotPasswordForm` to take props `{ resetPath: string; signInPath: string }` (default customer paths) → `redirectTo: resetPath`, back link `signInPath`; `ResetPasswordForm` takes `{ signInPath: string }`.
- Update links: `/signin` → `SIGN_IN.customer`, `/signup` → `/sign-up`, `/login` → `SIGN_IN.staff`, `/rider/signin` → `SIGN_IN.rider` (incl. `rider-shell.tsx` `isSignIn` check, `rider-profile.tsx`, `sign-up-form.tsx`, `email-verified/page.tsx` → staff link `HOME.staff`, `sign-in-form.tsx` staff default landing `HOME.staff`, staff sign-in "Forgot password?" → `/internal/forgot-password`, rider's → `/rider/forgot-password`).
- UI text: "Staff sign-in" heading stays; any "Login"/"Log in"/"Register" text → "Sign in"/"Sign up".

- [ ] **Step 1:** Do the moves and edits.
- [ ] **Step 2: Verify** `grep -rnE "/login|/signin|/signup|rider/signin" app components lib hooks context constants proxy.ts` → no hits; `npx tsc --noEmit`, `npm run lint`, `npm test` clean.
- [ ] **Step 3: Commit** `refactor(auth): sign-in/sign-up wording, staff and rider sign-in pages`.

### Task 4: E2E paths, docs, browser check

**Files:** `tests/e2e/helpers.ts`, `tests/e2e/access.spec.ts` (new paths); `CLAUDE.md` route section if it lists old paths (only paths, the full CLAUDE.md rewrite is a separate to-do).

- [ ] **Step 1:** Update e2e paths (`/login` → `/internal/sign-in`, `**/dashboard` → `**/internal/dashboard`, `/signin` → `/sign-in`, `/dashboard`, `/admin/users` → `/internal/...`).
- [ ] **Step 2: Browser check** (server on :3100, restart after the moves): signed out `/internal/dashboard` → `/internal/sign-in?next=…`; `/rider/jobs/x` → `/rider/sign-in?next=…`; `/account` → `/sign-in?next=…`; staff sign-in → `/internal/dashboard`; `/internal/forgot-password` sends with `redirectTo` `/internal/reset-password` (check network request body).
- [ ] **Step 3:** Run `npm run test:e2e` if the e2e users exist; otherwise report it as not run.
- [ ] **Step 4: Commit** `test(routes): e2e paths for /internal and sign-in`.
