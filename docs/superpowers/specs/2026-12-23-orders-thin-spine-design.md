# Orders — Thin Spine (Design)

**Date:** 2026-12-23
**Status:** Awaiting approval
**Author:** Bea (with Claude)

## Intent & why

Orders are the heart of the app, but today they are **demo-only**: nothing
writes to the `orders` table, and status changes happen only in the in-memory
store (`contexts/store`). The schema fully models orders, but no runtime code
uses it.

This slice makes orders **genuinely exist** for the minimal path that proves
the lifecycle end-to-end: a customer places an order (persisted to the DB), and
staff move it through its status lifecycle server-side, with an auditable event
trail. The immediate motivation is to **unblock order notifications** (bell +
email + push), which need a real server event (`confirmed`,
`out_for_delivery`) to fire on. It is deliberately *not* the full order epic.

## Goals

1. A customer can place an order from their cart and it is **persisted** to the
   DB (`Order` + `OrderItem`), with **server-computed, authoritative totals**.
2. Staff can transition an order server-side: `placed → confirmed →
   out_for_delivery → delivered`, plus `cancel`, each recorded as an
   `OrderEvent` and audited, gated by the existing `orders` RBAC module.
3. The admin Orders list/detail show **real** orders and expose the status
   actions (replacing the demo store wiring for these screens).
4. A customer sees their **real** order history and a placed order's detail.
5. After this ships, an order notification dispatcher can hang off the
   `confirmed` and `out_for_delivery` transitions with no further order work.

## Non-goals (explicitly later slices)

- Online payments (GCash / Maya / card) and any payment-gateway integration.
- Wallet application, refunds, COD remittance.
- Rider assignment, the rider app, and proof of delivery.
- Delivery-zone management UI; walk-in / phone (counter) orders.
- Special-discount *program* enrolment flows (only the pricing effect needed to
  compute a correct total is in scope — see Constraints).
- The notification feature itself (separate slice, unblocked by this one).
- Reworking the demo `awaiting_shopper` / weight-change / ready-pickup flows.

## Anti-goals (would make this a failure)

- Trusting client-supplied prices or totals when creating an order.
- Letting two concurrent placements oversell stock, or double-charging an
  idempotent retry with a new order.
- A status transition that skips validation (e.g. `placed → delivered`) or that
  writes the status without an `OrderEvent` / audit row.
- Expanding mid-slice into payments, refunds, or rider work.

## Constraints

- **Stack & pattern:** mirror the existing layered pattern used by banners and
  static pages — `schema (exists) → service (validates + audits) → API route
  (`requirePermission('orders', …)` → `requireInternal()`) → hook → UI`.
  Prisma 7.10.1 (client at `./prisma/generated`), Zod 4, Next 16 App Router,
  Better Auth, TanStack Query.
- **No schema migration:** `orders`, `order_items`, `order_events` already exist
  (migration `20261205120000_full_erd`). This slice adds **no** new models.
- **Wording:** "log in" / "login", never "sign in".
- **Money in integer cents**, matching the schema (`*_cents` columns).
- **Server-authoritative pricing:** totals (item prices, cut fees, store +
  special discounts, delivery fee) are computed on the server from the DB. The
  demo math in `lib/logic.ts` operates on the in-memory store; the needed parts
  are **ported to a server pricing function that reads Prisma** — not imported
  as-is.
- **Tests on the test DB / port 3101**, never production. Stage only; no commit,
  push, or migration without separate approval.

## Approaches considered

- **Thin spine (chosen).** Build only: persist a placed order with
  server-authoritative pricing, and server-side status transitions with an
  event trail, plus the minimal admin + customer read surfaces. Payments limited
  to COD / pay-at-pickup. Rationale: unblocks notifications fast, keeps the
  largest subsystem in the app from becoming one giant risky build, and leaves
  clean seams for later slices.
- **Full orders epic (rejected for now).** Plan and build the whole order
  system (payments, refunds, rider + proof of delivery, remittance, wallet)
  before notifications. Rejected: far larger commitment than the stated goal
  needs; better delivered as its own multi-slice project later.

## The design (decided parts)

### Payment & fulfillment (v1 calls)

- **Payment method:** `cod` or `pay_at_pickup` only; `paymentStatus = unpaid`.
  No gateway. Other methods are rejected at validation in this slice.
- **Fulfillment:** `delivery` or `pickup` (both already in the enum).
- **"Out for delivery" is a staff action** (admin / order desk), because rider
  assignment is out of scope. A later rider slice can move the trigger.

### Order creation

- Entry: a customer-facing endpoint (server action or `POST /api/orders`) that
  takes the cart (`CartLine[]`), chosen fulfillment, address/slot, and payment
  method — **not** prices.
- A **server pricing function** recomputes every line and the order totals from
  the DB (branch product price for the channel, cut fee, store discount, special
  discount effect, delivery fee) and builds the `Order` + `OrderItem` rows.
- **Idempotent** via `idempotencyKey` (client-generated per checkout attempt):
  a retry returns the same order rather than creating a second.
- **Stock:** decrement branch stock on placement via `InventoryMovement`, inside
  the same transaction as the order write, so concurrent placements cannot
  oversell. `cancel` restores stock.
- Initial status `placed`; `placedAt` set; `pickupPin` generated.

### Status transitions (`services/orders.ts`)

- `confirmOrder`, `markOutForDelivery`, `markDelivered`, `cancelOrder`.
- Each validates the current→next transition against an allowed-transition map
  (reject illegal jumps with a 400/`invalid`), writes an `OrderEvent`
  (`status_change`) with from/to, sets the matching timestamp
  (`confirmedAt` / `completedAt` / `cancelledAt`), and writes an audit row.
- Gated by `requirePermission('orders', 'update')`; creation uses
  `requirePermission('orders', 'create')` or the customer-auth path for the
  customer endpoint (builder to confirm which guard the customer placement uses
  — it is a customer action, not an internal one).

### Read surfaces

- **Admin Orders** (`app/internal/orders` list + `[id]` detail): read real orders
  (list filtered by branch/status/date per existing UI), show the status action
  buttons wired to the transition API via a hook. Reuse existing components;
  swap the store source for real data.
- **Customer**: order history list + order detail read the signed-in customer's
  real orders.

### Where notifications will attach (next slice, not built here)

- `confirmOrder` and `markOutForDelivery` are the seam: a later slice calls a
  `dispatchOrderNotification(orderId, event)` from inside those service methods.
  No hook is added now, but the methods are structured so one can be.

## What is left to the builder

- Exact file paths and function signatures (the plan fixes these).
- Which demo order screens map to which real data, field by field.
- The precise allowed-transition map and which illegal transitions to test.
- How much of `lib/logic.ts` pricing to port vs. re-derive, and the exact
  server pricing function shape.
- The customer placement guard (customer session vs. an internal permission).
- Verifying the demo `OrderStatus` superset (`awaiting_shopper` appears in
  `lib/logic.ts` but not the DB enum) does not leak into persisted orders.

## Verification

- Unit + DB tests on the test DB (port 3101): order creation (pricing correct,
  idempotent, stock decremented, illegal payment rejected), each transition
  (legal path writes event + timestamp; illegal jump rejected; cancel restores
  stock), and RBAC (a non-`orders` actor is refused).
- `tsc` clean; full unit suite green.
- Manual: place an order as a customer in the app, see it in admin, move it to
  confirmed → out-for-delivery → delivered.

## Open decisions for review (my default calls)

1. Payment = COD / pay-at-pickup only, `unpaid`. **(confirmed with Bea)**
2. Staff set "out for delivery". **(confirmed with Bea)**
3. Server-authoritative pricing. **(confirmed with Bea)**
4. Stock decremented on placement, restored on cancel. *(my call — flag if you
   want stock left alone in v1.)*
5. Customer placement is a customer-session action (not an internal permission).
   *(my call — confirm during planning.)*
