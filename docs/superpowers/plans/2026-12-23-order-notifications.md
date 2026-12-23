# Order Notifications Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Notify a customer on their order's **confirmed** and **out_for_delivery** transitions across three channels — in-app bell, email, and web push — via a best-effort dispatcher hung off the existing order-transition seam.

**Architecture:** `confirmOrder`/`markOutForDelivery` in `services/orders.ts` call `dispatchOrderNotification(order, event)` after the transition commits. The dispatcher fans out to three isolated, best-effort channels: a `Notification` DB row (bell), an email (Resend + `EmailLog`), and web push (`web-push` + VAPID, pruning dead endpoints). Read side: customer-scoped notification APIs + a bell in the shopper header. Layered as elsewhere: schema (Zod) → prisma/helper → service → API route → hook → UI.

**Tech Stack:** Next 16 (App Router), Prisma 7 (client `./prisma/generated`), Zod 4, TanStack Query, `@react-email/components` + Resend (`lib/email/send.ts`), `web-push`, Better Auth (real customer session in the shopper app), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-23-order-notifications-design.md`

## Global Constraints

- Wording: **"login" / "log in", never "sign in"** — in code, UI copy, emails, tests, comments.
- **A notification failure must never fail or roll back a transition**, and one channel's failure must not block the others. Every channel is best-effort and isolated.
- **No schema migration in this slice.** Tables `notifications`, `push_subscriptions`, `email_logs` already exist. `EmailLog.template` reuses the existing `order_confirmation` enum value for both events (no new enum value).
- Recipient = the order's customer `User`: `Notification.userId` / `PushSubscription.userId` / the customer's `User.email`. `Customer` has `userId` (unique) and a `user` relation; `Customer` has **no** email column — email is on `User`.
- VAPID production keys are set by the user in Vercel; dev keys live in `.env.local` (gitignored). New env vars are **optional** at runtime (dev must boot without them); required only in production (`productionIssues` in `lib/env.ts`).
- Money/order rows are never mutated by notification code — read-only on orders.
- Integer cents, uuid v7 ids, `withApi` + `HttpError` helpers (`services/access/shared.ts`), `apiFetch` client helper — as in the orders slice.
- **Stage only** — no `git commit`/`git push` without separate approval. Exclude `next-env.d.ts` and `test-results/`.
- DB tests: `node scripts/with-test-db.mjs npx vitest run -c vitest.db.config.ts <file>`. Unit tests: `npx vitest run <file>`. Test DB only, never production.
- **Stop for user approval before installing `web-push`** (Task 6) and before any migration/seed.

## Review Focus

- **Best-effort isolation:** when the email send throws (or push throws), the `Notification` row is still written and the transition still succeeds. → Task 4 (email-throws) and Task 6 (push-throws) tests.
- **Cross-user access:** a customer reading/marking another user's notification is refused (no-op / 404), never leaking or mutating another user's row. → Task 1 (`markRead` cross-user no-op) + Task 2 (API scoping) tests.
- **Dead push subscription pruning:** a `web-push` send that returns 404/410 deletes that `PushSubscription`; a transient error (500) does not. → Task 6 test.
- **Duplicate subscribe:** re-subscribing the same `endpoint` upserts (updates keys), never creating a second row. → Task 5 (`endpoint` unique upsert) test.
- **Missing recipient email:** a customer whose `User.email` is null/blank → the email channel skips cleanly (no throw, logged), bell + push unaffected. → Task 3 (`sendOrderEmail` guard) test.

---

### Task 1: Notification persistence (schema + helper)

**Files:**
- Create: `schema/notifications.ts`
- Create: `prisma/helper/notification.ts`
- Test: `tests/db/notifications.db.test.ts`

**Interfaces:**
- Produces:
  - `notificationListSchema` (Zod `strictObject`: `unreadOnly?: boolean`, `take?: int 1..100 default 30`), `NotificationListInput`.
  - `createNotification(db, { userId: string; orderId?: string; title: string; body: string }): Promise<NotificationRow>` where `db = PrismaClient | Prisma.TransactionClient`.
  - `listNotificationRows(userId: string, opts?: { unreadOnly?: boolean; take?: number }): Promise<NotificationRow[]>` — newest first (`createdAt desc`).
  - `unreadCount(userId: string): Promise<number>` — `readAt: null`.
  - `markRead(id: string, userId: string): Promise<void>` — sets `readAt = now()` only `where: { id, userId }` (cross-user = zero rows, no throw).
  - `markAllRead(userId: string): Promise<void>` — all unread for the user.
  - `NotificationRow = Prisma.notificationGetPayload<{}>` (bare row).

- [ ] **Step 1: Write the failing test** `tests/db/notifications.db.test.ts` — seed two existing test-DB users (A, B). Assert: `createNotification` for A returns a row with `readAt: null`; `unreadCount(A)=1`; `listNotificationRows(A)` returns it; `markRead(rowA.id, B)` leaves it unread (`unreadCount(A)` still 1) — cross-user no-op; `markRead(rowA.id, A)` then `unreadCount(A)=0`; a second A row + `markAllRead(A)` → `unreadCount(A)=0`; `listNotificationRows(A,{unreadOnly:true})` empty after.
- [ ] **Step 2: Run test, verify it fails** — `node scripts/with-test-db.mjs npx vitest run -c vitest.db.config.ts tests/db/notifications.db.test.ts`. Expected: FAIL (module/functions missing).
- [ ] **Step 3: Implement** `schema/notifications.ts` and `prisma/helper/notification.ts` with the signatures above. Prisma model accessor is `prisma.notification`.
- [ ] **Step 4: Run test, verify it passes.** Expected: PASS.
- [ ] **Step 5: Stage** `git add schema/notifications.ts prisma/helper/notification.ts tests/db/notifications.db.test.ts`.

---

### Task 2: Notification read API + hooks (in-app read side)

**Files:**
- Create: `services/notifications.ts`
- Create: `app/api/notifications/route.ts`, `app/api/notifications/[id]/read/route.ts`, `app/api/notifications/read-all/route.ts`
- Create: `hooks/use-notifications.ts`
- Modify: `constants/query-keys.ts`
- Test: `tests/unit/notifications-route.test.ts`

**Interfaces:**
- Consumes: Task 1 helpers; `requireCustomer(): Promise<SessionUser>` (`lib/auth/session.ts`, `.id` = userId); `withApi` (`lib/http.ts`); `apiFetch` (`lib/api-client.ts`).
- Produces:
  - `services/notifications.ts`: `listMyNotifications(actor, input?)`, `myUnreadCount(actor)`, `markMyNotificationRead(actor, id)`, `markAllMyRead(actor)` — all use `actor.id` as userId.
  - `GET /api/notifications` → `{ notifications: NotificationRow[], unreadCount: number }` (parses `notificationListSchema` from query).
  - `POST /api/notifications/[id]/read` → `{ ok: true }`. `POST /api/notifications/read-all` → `{ ok: true }`.
  - `hooks/use-notifications.ts`: `useNotifications()` (fetches list + unreadCount, `refetchInterval` ~30s), `useMarkNotificationRead()`, `useMarkAllRead()` (invalidate the notifications key).
  - `constants/query-keys.ts`: add `notifications: ['shop','notifications']`.

- [ ] **Step 1: Write the failing test** `tests/unit/notifications-route.test.ts` (pattern: `tests/unit/orders-route.test.ts` — mock `requireCustomer` + `services/notifications`). Assert: `GET` returns `{notifications, unreadCount}` for the session user and passes `?unreadOnly=true` through; `POST [id]/read` calls `markMyNotificationRead(actor, id)` and returns ok; unauthenticated (`requireCustomer` throws 401/403) → that status. GET handler called with `(req, ctx)`; `[id]` route reads `ctx.params`.
- [ ] **Step 2: Run test, verify it fails** — `npx vitest run tests/unit/notifications-route.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the service, three routes, hooks, and the query key.
- [ ] **Step 4: Run test, verify it passes**, then `npx tsc --noEmit`. Expected: PASS, no errors.
- [ ] **Step 5: Stage** the created files + `constants/query-keys.ts`.

---

### Task 3: Email templates + `sendOrderEmail`

**Files:**
- Create: `lib/email/templates/order-confirmed.tsx`, `lib/email/templates/order-out-for-delivery.tsx`
- Create: `lib/email/order.ts`
- Test: `tests/db/order-email.db.test.ts`

**Interfaces:**
- Consumes: `sendEmail({to, subject, react})` (`lib/email/send.ts`); `OrderRow` (`prisma/helper/order.ts`).
- Produces:
  - Two `@react-email/components` components taking `{ orderNumber: string; customerName: string }` (no existing template to match — keep simple; "login" wording if any account copy). Builder owns exact copy.
  - `lib/email/order.ts`: `sendOrderEmail(order: OrderRow, event: 'confirmed'|'out_for_delivery'): Promise<void>` — resolves recipient email via `prisma.customer.findUnique({ where: { id: order.customerId }, select: { userId: true, firstName: true, user: { select: { email: true } } } })`; **if no email, returns without sending** (guard); else renders the event's template, calls `sendEmail`, and writes an `EmailLog` row (`template: 'order_confirmation'`, `userId`, `orderId: order.id`, `status`, `providerMessageId`/`error`). Never throws to the caller — on send failure, log an `EmailLog` row with `status` failed + `error` and return.
- Produces for Task 4: `sendOrderEmail`.

- [ ] **Step 1: Write the failing test** `tests/db/order-email.db.test.ts` — seed a customer + order (reuse the orders-service test seeding). With `RESEND_API_KEY` empty (test env), assert `sendOrderEmail(order,'confirmed')` writes one `EmailLog` row (`orderId`, `template: 'order_confirmation'`, a sent/queued status) and does not throw. Second assert: a customer whose `User.email` is null → **no** `EmailLog` row and no throw (guard).
- [ ] **Step 2: Run test, verify it fails** — `node scripts/with-test-db.mjs npx vitest run -c vitest.db.config.ts tests/db/order-email.db.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the two templates + `lib/email/order.ts`.
- [ ] **Step 4: Run test, verify it passes.** Expected: PASS.
- [ ] **Step 5: Stage** the created files.

---

### Task 4: Dispatcher (bell + email) wired into the order seam

**Files:**
- Create: `lib/notifications/dispatch.ts`
- Modify: `services/orders.ts` (`confirmOrder`, `markOutForDelivery`)
- Test: `tests/db/order-notify.db.test.ts`

**Interfaces:**
- Consumes: `createNotification` (Task 1), `sendOrderEmail` (Task 3), `OrderRow`.
- Produces:
  - `lib/notifications/dispatch.ts`: `dispatchOrderNotification(order: OrderRow, event: 'confirmed'|'out_for_delivery'): Promise<void>` — resolves `userId` via `order.customer` is names-only, so look up `prisma.customer.findUnique({ where: { id: order.customerId }, select: { userId: true } })`; builds per-event `title`/`body` (from `order.number`; builder owns strings); then **awaits each channel in its own try/catch** (`createNotification`, then `sendOrderEmail`), logging and swallowing errors so neither can throw or block the other. (Web push channel is added in Task 6.)
  - `services/orders.ts`: after `transition(...)` returns in `confirmOrder`, call `await dispatchOrderNotification(updated, 'confirmed')`; in `markOutForDelivery`, `'out_for_delivery'`. `markDelivered`/`cancelOrder` do **not** dispatch.
- Produces for Task 6: the dispatcher function (Task 6 adds the push call inside it).

- [ ] **Step 1: Write the failing test** `tests/db/order-notify.db.test.ts` — seed customer + order (orders-service pattern), place it. Assert: `confirmOrder(staff, id)` writes exactly one `Notification` row for the customer's user (`orderId` set, unread) and one `EmailLog` row; `markOutForDelivery` adds a second `Notification` + `EmailLog`. Best-effort: with `sendOrderEmail` spied to throw (`vi.spyOn`), `confirmOrder` still resolves, the status is `confirmed`, and the `Notification` row is still written.
- [ ] **Step 2: Run test, verify it fails** — `node scripts/with-test-db.mjs npx vitest run -c vitest.db.config.ts tests/db/order-notify.db.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `dispatch.ts` and wire the two service functions.
- [ ] **Step 4: Run test, verify it passes**, then re-run `tests/db/orders-service.db.test.ts` (regression — the seam changed). Expected: both PASS.
- [ ] **Step 5: Stage** `lib/notifications/dispatch.ts services/orders.ts tests/db/order-notify.db.test.ts`.

---

### Task 5: Web push env + subscribe API + helper

**Files:**
- Modify: `lib/env.ts`
- Create: `schema/push.ts`, `prisma/helper/push.ts`, `app/api/push/subscribe/route.ts`
- Create: `hooks/use-push.ts` (client subscribe/unsubscribe calls only; the browser flow is finished in Task 6)
- Test: `tests/db/push-subscribe.db.test.ts`, `tests/unit/push-route.test.ts`

**Interfaces:**
- Consumes: `requireCustomer`, `withApi`, `apiFetch`.
- Produces:
  - `lib/env.ts`: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY` — all `optional(z.string())`; `productionIssues` requires all four when `NODE_ENV==='production'`.
  - `schema/push.ts`: `pushSubscriptionSchema` (Zod `strictObject`: `endpoint` url string, `keys: { p256dh: string, auth: string }`), `PushSubscriptionInput`.
  - `prisma/helper/push.ts`: `upsertSubscription(userId, { endpoint, p256dh, auth }): Promise<void>` (upsert on unique `endpoint`), `deleteSubscription(endpoint: string): Promise<void>`, `listSubscriptions(userId): Promise<PushSubRow[]>`.
  - `POST /api/push/subscribe` → parses `pushSubscriptionSchema`, `upsertSubscription(actor.id, ...)`, `{ ok: true }`. `DELETE` → removes by `endpoint` (from body or `?endpoint=`).
  - `hooks/use-push.ts`: `subscribeToPush()` / `unsubscribeFromPush()` client helpers that POST/DELETE the endpoint (the actual `PushManager` wiring + registration lands in Task 6).

- [ ] **Step 1: Write the failing tests** — (a) `tests/db/push-subscribe.db.test.ts`: `upsertSubscription(userId, sub)` then upsert the **same endpoint** again with new keys → exactly one row, keys updated (no duplicate); `listSubscriptions(userId)` returns it; `deleteSubscription(endpoint)` removes it. (b) `tests/unit/push-route.test.ts` (pattern: `orders-route.test.ts`): `POST` with a valid body calls `upsertSubscription(session.id, ...)`; a malformed body → 400; unauthenticated → 401/403.
- [ ] **Step 2: Run tests, verify they fail** — db: the with-test-db command; unit: `npx vitest run tests/unit/push-route.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** env vars, schema, helper, route, and the `use-push` call helpers.
- [ ] **Step 4: Run both tests, verify they pass**, then `npx tsc --noEmit`. Expected: PASS, no errors.
- [ ] **Step 5: Stage** the created/modified files.

---

### Task 6: Web push send + service worker + client subscribe flow

**Files:**
- Create: `lib/notifications/push.ts`, `public/sw.js`
- Modify: `lib/notifications/dispatch.ts` (add the push channel), `hooks/use-push.ts` (full browser flow), the `/account/notifications` settings screen (`components/shopper/account-pages.tsx` — add a push opt-in toggle)
- Test: `tests/unit/order-push.test.ts`
- **Dependency:** `web-push` (STOP for user approval before `pnpm add web-push`)

**Interfaces:**
- Consumes: `listSubscriptions`, `deleteSubscription` (Task 5); VAPID env; the dispatcher (Task 4).
- Produces:
  - `lib/notifications/push.ts`: `sendOrderPush(userId: string, payload: { title: string; body: string; url: string }): Promise<void>` — configures `web-push` with VAPID; sends to every subscription; on a `statusCode` of 404/410 calls `deleteSubscription(endpoint)`; other errors are logged and swallowed. No-op (returns) when VAPID env is unset.
  - `dispatch.ts`: add an isolated `await sendOrderPush(userId, ...)` channel alongside bell + email.
  - `public/sw.js`: `push` event → `showNotification(title, { body, data: { url } })`; `notificationclick` → focus/open `data.url`.
  - `hooks/use-push.ts`: register `/sw.js`, `Notification.requestPermission()`, `PushManager.subscribe({ applicationServerKey: NEXT_PUBLIC_VAPID_PUBLIC_KEY })`, POST via the Task 5 helper; unsubscribe mirrors.
  - Settings screen: a toggle calling `subscribeToPush`/`unsubscribeFromPush`.

- [ ] **Step 1: Write the failing test** `tests/unit/order-push.test.ts` — mock `web-push` (`vi.mock`) and `prisma/helper/push`. Assert: `sendOrderPush(userId, payload)` calls `webpush.sendNotification` once per subscription returned by `listSubscriptions`; a subscription whose send rejects with `{ statusCode: 410 }` triggers `deleteSubscription(endpoint)`; a `{ statusCode: 500 }` does **not** delete; the function resolves either way (never throws); with VAPID env unset it sends nothing.
- [ ] **Step 2: Run test, verify it fails** — `npx vitest run tests/unit/order-push.test.ts`. Expected: FAIL.
- [ ] **Step 3: Get user approval, then** `pnpm add web-push` (+ `@types/web-push` dev). Implement `push.ts`, wire the dispatcher, write `public/sw.js`, finish `use-push.ts`, add the settings toggle.
- [ ] **Step 4: Run test, verify it passes**; re-run `tests/db/order-notify.db.test.ts` (dispatcher changed — push env unset in test, so push is a no-op and the bell+email asserts still hold); `npx tsc --noEmit`. Expected: all PASS, no errors.
- [ ] **Step 5: Stage** the created/modified files (exclude `.env.local`).

---

### Task 7: Bell UI in the shopper header

**Files:**
- Modify: `components/shopper/shop-shell.tsx` (+ a small `NotificationBell` component, co-located or `components/shopper/notification-bell.tsx`)
- Test: manual (preview) — see Step 3.

**Interfaces:**
- Consumes: `useNotifications`, `useMarkNotificationRead`, `useMarkAllRead` (Task 2); the real customer session already in `shop-shell.tsx` (`isCustomer`).

- [ ] **Step 1: Implement** a bell icon + unread-count badge in the shopper header, shown only for logged-in customers (`isCustomer`). Clicking opens a dropdown/sheet listing recent notifications (read/unread styling); clicking an item marks it read and routes to `/my-orders` (or `/my-orders/[id]` when `orderId` is present); a "mark all read" action. Copy uses "login" wording if any.
- [ ] **Step 2: `npx tsc --noEmit`** — Expected: no errors.
- [ ] **Step 3: Manual verify in preview** — `preview_start` the dev server; as a logged-in customer, confirm the bell shows an unread badge after an order is confirmed and the list marks read on click. (UI has no unit test in this stack; the data path is covered by Tasks 1–2 tests.)
- [ ] **Step 4: Stage** the modified/created files.

---

## Final step (executor)

After Task 7: run the **full unit suite** (`npx vitest run`) + the **order/notification DB suites** + `npx tsc --noEmit`, all green. Then the mandatory **whole-branch review** (fresh reviewer, most capable model) per the executor skill, re-grade findings, fix Critical/Important (each RED→GREEN), ledger rulings + deferred minors. **Nothing commits without separate user approval.** Surface for the user: the VAPID production keys they must set in Vercel, and the one manually-verified piece (browser push round-trip).
