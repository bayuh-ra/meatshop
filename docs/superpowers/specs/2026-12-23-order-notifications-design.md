# Order Notifications — Design

**Date:** 2026-12-23
**Author:** Bea (LAP IT)
**Builds on:** [orders thin spine](2026-12-23-orders-thin-spine-design.md) — the notification seam (`confirmOrder` / `markOutForDelivery` in `services/orders.ts`) this slice fills.

## Intent & why

When staff move an order to **confirmed** or **out for delivery**, the customer should find out right away, through three channels at once: an **in-app bell**, an **email**, and a **web push** notification. Today the order spine records those transitions and writes an `OrderEvent` audit trail, but nothing reaches the customer. This slice delivers the customer-facing half.

## Goals

- A dispatcher that fires on the two customer-facing transitions and fans out to three channels, best-effort, without ever failing or rolling back a committed status change.
- **In-app:** persist `Notification` rows and show a real bell (icon + unread badge + list) in the shopper header for logged-in customers, with mark-read.
- **Email:** send a per-event email through the existing Resend `sendEmail`, logged to `EmailLog`.
- **Web push:** a full subscribe flow (service worker, permission prompt, stored `PushSubscription`) and server-side send, with dead-endpoint pruning.

## Non-goals / anti-goals

- No notifications on other statuses (delivered, cancelled, placed) in this slice — only **confirmed** and **out_for_delivery**.
- No staff-side alerts ("new order placed"). Customer-facing only.
- No SMS.
- No notification **preferences** engine (quiet hours, per-channel opt-out beyond the push permission itself). The existing `/account/notifications` settings screen gets the push opt-in toggle; finer preferences are later.
- No digest/batching/retry queue (see Approaches → why not an outbox).
- Not rewiring the demo product catalog or cart. The shopper **auth/account** layer is already real (`shop-shell.tsx` loads a real customer session); only catalog/cart is demo, and this slice doesn't touch it.

## Constraints

- **Wording:** "login" / "log in", never "sign in" — in code, UI copy, emails, tests, comments.
- **Money/ids unchanged:** notifications read order data; they never price or mutate orders.
- **Prod secrets are the user's:** VAPID production keys are set by Bea in Vercel; Claude generates only a dev keypair into `.env.local` (gitignored). `web-push` is a new dependency (installed during implementation).
- **A notification failure must never fail a transition.** Every channel is best-effort and isolated.
- **Scope of delivery:** the recipient is the order's customer `User` (`Notification.userId`, `PushSubscription.userId`, and the customer email).
- Tables already exist (`notifications`, `push_subscriptions`, `email_logs`) — **no schema migration for the bell or push.** (Email logging: see the one open decision below.)
- Standing project rules still apply: stage only (no commit/push without separate approval); stop before any migration or seed, even on the test DB; tests on the test DB / port 3101, never production.

## Approaches considered

**A — Dispatcher after commit, best-effort per channel (CHOSEN).**
`transition()` commits the status change (and its `OrderEvent`) in its transaction; after it returns, `confirmOrder`/`markOutForDelivery` call `dispatchOrderNotification(updatedOrder, event)`. The dispatcher writes the `Notification` row, sends the email, and sends web push — each in its own try/catch, failures logged, nothing thrown back. Simple, resilient, matches the seam already placed. **Cost:** a crash in the gap between commit and dispatch loses that one notification (the status change still stands). Acceptable for v1.

**B — Notification row inside the transition tx, email+push after commit.**
Makes the bell row atomic with the status change. **Rejected for v1:** it splits the dispatcher across the tx boundary and couples the transition helper to notifications for a small reliability gain. (This is the cheap upgrade if the bell's consistency ever matters more.)

**C — Outbox table + background worker drains and retries.**
Most reliable: survives crashes, retries failed sends. **Rejected:** adds a table and a job runner the app doesn't have yet. This is the real upgrade path if delivery guarantees become a requirement.

**Delivery timing (within A):** the dispatcher is **awaited** before the transition API responds (not fire-and-forget) — on Vercel serverless, work after the response can be frozen. Email+push add a few hundred ms to the staff action; acceptable.

## The how (decided)

### 1. Dispatcher — `lib/notifications/dispatch.ts`
- `dispatchOrderNotification(order: OrderRow, event: 'confirmed' | 'out_for_delivery'): Promise<void>` — best-effort, never throws.
- Resolves the recipient `userId` from the order's customer. Builds per-event `title`/`body` from the order number + status (copy left to the builder; "login" wording rule applies to any account-related copy).
- Calls, each isolated: `createNotification` (DB), `sendOrderEmail` (Resend + `EmailLog`), `sendOrderPush` (web-push to every `PushSubscription` for the user, pruning dead endpoints on 404/410).
- Wired into `services/orders.ts`: `confirmOrder` → event `confirmed`; `markOutForDelivery` → event `out_for_delivery`. No other transition notifies.

### 2. In-app bell
- `prisma/helper/notification.ts`: `createNotification`, `listNotificationRows(userId, {unreadOnly?, take?})`, `unreadCount(userId)`, `markRead(id, userId)`, `markAllRead(userId)` — all scoped by `userId`; mark-read is a no-op if the row isn't the user's (no cross-user leak).
- `schema/notifications.ts`: Zod for the list filter + mark-read params.
- `services/notifications.ts`: customer-scoped `listMyNotifications`, `myUnreadCount`, `markMyNotificationRead`, `markAllMyRead` (actor = customer session).
- API (`requireCustomer`): `GET /api/notifications` (list + unreadCount), `POST /api/notifications/[id]/read`, `POST /api/notifications/read-all`.
- `hooks/use-notifications.ts`: `useNotifications` (list + unread, polled on an interval), `useMarkNotificationRead`, `useMarkAllRead`. Query keys added to `constants/query-keys.ts`.
- UI: bell icon + unread badge in the shopper header (`shop-shell.tsx`), logged-in customers only; a dropdown/sheet lists recent notifications (read/unread), clicking one marks it read and routes to `/my-orders/[id]`.

### 3. Email
- React email components under `lib/email/templates/` for the two events, matching the existing `@react-email` house style (e.g. the password-reset template).
- Sent via the existing `sendEmail` (dev logs to console; prod via Resend). Each send writes an `EmailLog` row (template, userId, orderId, status, providerMessageId/error).

### 4. Web push
- Dependency `web-push`; env `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, and `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, added to `lib/env.ts`. Dev keypair → `.env.local`; prod → Vercel (Bea).
- `public/sw.js`: handles `push` (shows the notification with a target URL) and `notificationclick` (focuses/opens the order URL).
- Client: `hooks/use-push.ts` + a toggle on the `/account/notifications` settings screen — requests permission, subscribes via `PushManager` with the public key, and `POST`s the subscription to the API; unsubscribe removes it.
- API (`requireCustomer`): `POST /api/push/subscribe` (upsert by endpoint, store `{endpoint, p256dh, auth, userId}`), `DELETE` (remove by endpoint).
- Server send lives in the dispatcher's `sendOrderPush` (above).

### 5. Verification plan
- **DB tests:** confirming / marking-out-for-delivery an order writes one `Notification` row and one `EmailLog` row per event; a throwing email/push does **not** fail the transition (best-effort proven).
- **Unit tests:** notification API + push-subscribe route (mock `requireCustomer` + services, pattern from `orders-route`); the dispatcher's push step with `web-push` mocked — asserts one send per subscription and pruning on a 410.
- **Manual (flagged):** the service worker registration + browser permission + a real push round-trip can't be unit-tested; verified once in the preview. This is the only piece without automated coverage.

## One open decision (needs your answer)

**`EmailLog.template` enum has no `out_for_delivery` value.** To log the out-for-delivery email I either:
- **(Recommended) reuse `order_confirmation`** for both events' `EmailLog` rows — **no migration.** `EmailLog` is an internal audit log; the row still carries `orderId` + `sentAt`, and the email *content* differs regardless. Keeps this slice migration-free.
- **or add `order_out_for_delivery`** to the enum — cleaner logs, but a schema **migration** (needs your approval + apply to test then prod, per the standing rule).

Default if you don't object: reuse, no migration.

## Left to the builder

- Exact email copy and bell/notification UI styling (consistent with the shopper app; "login" wording).
- Service-worker scope and the notification payload shape.
- Poll interval for the bell.
- Notification `title`/`body` strings per event.
