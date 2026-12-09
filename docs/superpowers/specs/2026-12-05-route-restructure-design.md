# Route restructure: `/internal` and `/rider` — short design

Date: 2026-12-05 · App: freshmart-production · Size: small change (mostly moves + link updates)
Source: Raymond's Dec 5 meeting decisions.

## Why
Back-office, customer and rider pages must be clearly separated in the URL and in the
folder tree, so every new module lands in the right place (and CLAUDE.md can describe it).
"Login" vs "sign in" duplication must go: one word everywhere.

## Target layout
| Who | Folder | URL |
|---|---|---|
| Customer pages | `app/(shop)/…` (unchanged) | `/`, `/cart`, `/account/…`, `/my-orders` … |
| Customer auth | `app/(auth)/sign-in`, `sign-up`, `forgot-password`, `reset-password`, `email-verified` | `/sign-in`, `/sign-up`, … |
| Staff sign-in + reset | `app/(auth)/internal/sign-in`, `forgot-password`, `reset-password` | `/internal/sign-in`, … |
| Staff pages | `app/internal/…` (**real folder**, everything now in `app/(protected)/`) | `/internal/dashboard`, `/internal/orders`, `/internal/admin/users`, `/internal/platform` … |
| Rider sign-in + reset | `app/(auth)/rider/sign-in`, `forgot-password`, `reset-password` | `/rider/sign-in`, … |
| Rider pages | `app/rider/…` (unchanged, minus `signin`) | `/rider`, `/rider/jobs/…` |

The `(auth)` group stays only so sign-in pages sit outside the guarded `internal/` and
`rider/` layouts (this also fixes today's bug: `/rider/signin` is inside the rider guard).

## Decisions (Raymond's)
- `internal/` is a real folder, not a `(group)`. Riders get `/rider`; riders cannot sign up.
- One word: **sign in / sign up**. `/login`, `/signin`, `/signup` disappear.

## My calls (correct me)
- Hyphenated URLs `/sign-in`, `/sign-up` (as in the meeting notes).
- Staff and riders get their own forgot/reset pages reusing the same form components,
  each linking back to its own sign-in.
- No redirects from old URLs (app is not live yet).
- Customer profile stays at `/account/profile`; no `/internal/profile` page is built now.
- Old prototype pages that only redirect (`app/shopper`) are left alone.

## What changes besides moves
- `lib/route-access.ts`: staff = `/internal/*` and `/rider/*`, except their sign-in/forgot/reset pages (public).
- `proxy.ts` and `StaffGuard`: signed-out staff → `/internal/sign-in?next=…`, rider paths → `/rider/sign-in?next=…`, customers → `/sign-in?next=…`.
- Every hard-coded link (~150) updated: nav, redirects, emails' callback paths, `?next=` targets.
- Tests: `route-access`, `proxy-matcher`, e2e helpers/specs updated to the new paths.

## Non-goals
New pages, rider password reset emails with different wording, any UI redesign.

## Done when
`npm test`, `npx tsc --noEmit`, `npm run lint` pass; in the browser: signed out `/internal/dashboard`
→ `/internal/sign-in`, staff sign-in lands on `/internal/dashboard`, `/rider` → `/rider/sign-in`,
customer `/account` → `/sign-in`, and no link in the nav points to an old URL (grep finds none).
