# Orders — Thin Spine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make orders genuinely DB-backed for the minimal lifecycle — a customer places an order (persisted, server-priced) and staff transition it `placed → confirmed → out_for_delivery → delivered` (+ cancel) with an audited event trail — enough to unblock order notifications.

**Architecture:** Mirror the banners/pages layered pattern: `schema (Zod) → prisma/helper (row access + audit) → service (validate + transact + audit) → API route (requirePermission / customer-auth) → hook → UI`. Order/OrderItem/OrderEvent tables already exist (migration `20261205120000_full_erd`); no schema migration. Per-line price is read authoritatively from `BranchProduct.priceCents`.

**Tech Stack:** Next 16 (App Router, Turbopack), Prisma 7.10.1 (client at `./prisma/generated`), Zod 4, Better Auth, TanStack Query, Vitest, Playwright.

**Spec:** docs/superpowers/specs/2026-12-23-orders-thin-spine-design.md

## Global Constraints

- Money is integer **cents**; all `*_cents` columns and computed totals are integers.
- **Server-authoritative pricing:** never accept client prices/totals. Line price = `BranchProduct.priceCents` for the (branch, product); cut fee from `CutOption`; discounts + delivery fee computed server-side.
- Payment method restricted to **`cod` | `pay_at_pickup`**, `paymentStatus = unpaid`. Any other method is a validation error.
- "Out for delivery" is a **staff** transition (no rider assignment in this slice).
- Status transitions follow the allowed map only; an illegal jump is a 400. Every transition writes one `OrderEvent` (`status_change`) **and** one audit row, in the same transaction as the status write.
- Order creation is **idempotent** on `idempotencyKey` and decrements branch stock (`InventoryMovement`) in the same transaction; cancel restores stock.
- RBAC: admin reads/transitions gated by `requirePermission('orders', 'read'|'update')` → `requireInternal()`. Customer placement + customer order reads use the customer session (`getCurrentUser()`, `userType === 'customer'`), scoped to the signed-in customer.
- Wording: "log in"/"login", never "sign in", in code, copy, tests, comments.
- Tests run on the **test DB / port 3101**, never production. Stage only — no commit/push/migration without separate approval. Exclude `next-env.d.ts`.

## Review Focus

- **Idempotent retry** — same `idempotencyKey` sent twice returns the one order, never two (Task 4 test).
- **Oversell under concurrency** — stock decrement and the order write share one transaction; available stock is re-checked inside it (Task 3 test: placing more than available fails; two concurrent placements don't both succeed past stock).
- **Illegal transition** — e.g. `placed → delivered`, or any transition from `cancelled`/`delivered`, is rejected with 400 and writes nothing (Task 4 test).
- **Price tampering** — a client-supplied price/total in the placement payload is ignored; the persisted totals come from the DB (Task 2 + Task 5 tests).
- **Cross-customer read** — a customer cannot fetch another customer's order; a non-`orders` staff actor is refused the admin routes (Task 5/6 tests).

---

### Task 1: Zod schemas + transition map

**Files:**
- Create: `schema/orders.ts`
- Create: `lib/orders/transitions.ts`
- Test: `tests/unit/orders-schema.test.ts`, `tests/unit/orders-transitions.test.ts`

**Interfaces:**
- Produces:
  - `placeOrderSchema` → `{ idempotencyKey: string (uuid), branchId: string (uuid), fulfillment: 'delivery'|'pickup', paymentMethod: 'cod'|'pay_at_pickup', slot: string, deliveryAddress?: {...}|null, lines: { productId: uuid, qty: int≥1, weightKg?: number>0, cutId?: uuid, note?: string }[] (min 1) }`. No price fields accepted.
  - `PlaceOrderInput = z.infer<typeof placeOrderSchema>`
  - `ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]>` covering only: `placed → [confirmed, cancelled]`, `confirmed → [out_for_delivery, cancelled]`, `out_for_delivery → [delivered, cancelled]`, terminal `delivered`/`cancelled` → `[]`. Other enum values map to `[]` (not used in this slice).
  - `canTransition(from: OrderStatus, to: OrderStatus): boolean`

- [ ] **Step 1: Write failing tests** — `placeOrderSchema` rejects an empty `lines`, a non-`cod`/`pay_at_pickup` payment method, and any extra `priceCents`/`totalCents` key (strip/ignore); accepts a valid delivery and a valid pickup payload. `canTransition('placed','delivered')` false; `canTransition('placed','confirmed')` true; `canTransition('delivered','confirmed')` false.
- [ ] **Step 2: Run tests — verify they fail** (module missing). Run: `npx vitest run tests/unit/orders-schema.test.ts tests/unit/orders-transitions.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `schema/orders.ts` (Zod 4, `.strict()` on the object so unknown keys like client prices are rejected) and `lib/orders/transitions.ts` (the map + `canTransition`). Import `OrderStatus` from the generated Prisma enums.
- [ ] **Step 4: Run tests — verify pass.** Expected: PASS.
- [ ] **Step 5: Commit** (per executor's commit policy).

---

### Task 2: Server pricing

**Files:**
- Create: `lib/orders/pricing.ts`
- Test: `tests/db/orders-pricing.db.test.ts`

**Interfaces:**
- Consumes: `PlaceOrderInput` (Task 1); Prisma client / a transaction client.
- Produces:
  - `priceOrder(db: PrismaClientOrTx, input: PlaceOrderInput): Promise<PricedOrder>` where `PricedOrder = { items: PricedLine[], subtotalCents, storeDiscountCents, specialDiscountCents, cutFeesCents, deliveryFeeCents, totalCents }` and `PricedLine` carries the fields needed to build an `OrderItem` row (productId, branchProductId, productName, sku, quantity, soldByWeight, unitPriceCents, cutOptionId, cutName, cutFeeCents, lineSubtotalCents, totalDiscountCents, finalPriceCents).
- Pricing rules (v1): unit price = `BranchProduct.priceCents` for (branchId, productId) — throw `notFound('Product')`/`invalid` if the product is not sold at the branch. Cut fee from the chosen `CutOption`. `storeDiscountCents`/`specialDiscountCents` = 0 in v1 unless a straightforward existing rule applies (builder: keep to what the DB makes available without new config; document any that is deferred as a `Ruling`). Delivery fee: for `pickup`, 0; for `delivery`, the branch's active `DeliveryZone` fee (flat model) or 0 when no zone — keep simple, no peak/weather surcharges in v1.

- [ ] **Step 1: Write failing DB test** — seed a branch, two branch-products with known `priceCents`, one weighted with a cut option fee; call `priceOrder` with a 2-line cart and assert each line's `unitPriceCents`/`finalPriceCents` and the order `subtotalCents`/`cutFeesCents`/`totalCents` equal the hand-computed integers; assert a product not sold at the branch throws; assert `pickup` gives `deliveryFeeCents === 0`.
- [ ] **Step 2: Run — verify fail.** Run: `node scripts/with-test-db.mjs npx vitest run tests/db/orders-pricing.db.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `priceOrder` reading `BranchProduct`, `CutOption`, `DeliveryZone` via the passed client. All integer cents.
- [ ] **Step 4: Run — verify pass.**
- [ ] **Step 5: Commit.**

---

### Task 3: Prisma helpers + order creation (persist + stock)

**Files:**
- Create: `prisma/helper/order.ts`
- Test: `tests/db/orders-create.db.test.ts`

**Interfaces:**
- Consumes: `PricedOrder` (Task 2), `PlaceOrderInput` (Task 1).
- Produces:
  - `createOrderRow(input: PlaceOrderInput, priced: PricedOrder, customerId: string): Promise<OrderRow>` — inside `prisma.$transaction`: (a) if an order with `input.idempotencyKey` exists, return it unchanged; (b) re-check available stock per line **inside the tx** (reuse the available-stock query — on-hand from `InventoryMovement` sum minus open reservations) and throw `invalid('stock', …)` if insufficient; (c) create `Order` (status `placed`, `placedAt` now, generated `number` + 6-digit `pickupPin`, totals from `priced`, `paymentStatus` `unpaid`) + `OrderItem`s; (d) write `InventoryMovement` negative rows to decrement; (e) write an initial `OrderEvent` (`status_change`, to `placed`).
  - `findOrderById(id): Promise<OrderRow | null>` (with items + events)
  - `listOrderRows(filter): Promise<OrderRow[]>` (branchId?, status?, date window — match the admin list's existing filters)
  - `listCustomerOrderRows(customerId): Promise<OrderRow[]>`
  - `setOrderStatusRow(tx, id, to, actorId, timestamps): Promise<OrderRow>` — update status + the matching timestamp; write `OrderEvent`.
  - `restoreStockRow(tx, order)` — positive `InventoryMovement`s to reverse a cancel.
  - `writeOrderAudit({...})` — one `audit_logs` row under the `orders` module (entity `order`), same shape as `writePageAudit`.
  - `OrderRow` type (select the fields the UI + service need).

- [ ] **Step 1: Write failing DB tests** — create an order and assert the row + items persist with `priced` totals, stock dropped by the ordered units, one `placed` event, a `pickupPin` of 6 digits; a second call with the **same** `idempotencyKey` returns the same order id and does **not** double-decrement; placing beyond available stock throws and writes nothing.
- [ ] **Step 2: Run — verify fail.** Run: `node scripts/with-test-db.mjs npx vitest run tests/db/orders-create.db.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the helpers; all multi-write paths inside `prisma.$transaction`.
- [ ] **Step 4: Run — verify pass.**
- [ ] **Step 5: Commit.**

---

### Task 4: Order service (place + transitions + reads + audit)

**Files:**
- Create: `services/orders.ts`
- Test: `tests/db/orders-service.db.test.ts`

**Interfaces:**
- Consumes: Tasks 1–3; `SessionUser` from `lib/auth/session`; `invalid`/`notFound`/`forbidden` from `services/access/shared`.
- Produces:
  - `placeOrder(customer: SessionUser, input: unknown): Promise<OrderRow>` — parse with `placeOrderSchema`; require `customer.userType === 'customer'`; resolve the customer's `Customer` id; `priceOrder` then `createOrderRow`.
  - `confirmOrder(actor, id)`, `markOutForDelivery(actor, id)`, `markDelivered(actor, id)`, `cancelOrder(actor, id, reason?)` — load order; `canTransition(current, target)` else `invalid('status', …)`; in a tx call `setOrderStatusRow` (+ `restoreStockRow` for cancel) and `writeOrderAudit`. Each sets the right timestamp (`confirmedAt`/`completedAt`/`cancelledAt`).
  - `listOrders(actor, filter)`, `getOrder(actor, id)` (admin reads), `listMyOrders(customer)`, `getMyOrder(customer, id)` (customer-scoped; `forbidden`/`notFound` on another customer's order).

- [ ] **Step 1: Write failing DB tests** — `placeOrder` happy path persists; a non-customer actor is rejected. `confirmOrder` moves `placed→confirmed`, writes event + audit, sets `confirmedAt`; `markDelivered` on a `placed` order throws and changes nothing; `cancelOrder` restores stock. `getMyOrder` of another customer's order throws.
- [ ] **Step 2: Run — verify fail.** Run: `node scripts/with-test-db.mjs npx vitest run tests/db/orders-service.db.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `services/orders.ts`.
- [ ] **Step 4: Run — verify pass.**
- [ ] **Step 5: Commit.**

---

### Task 5: Customer API + checkout wiring

**Files:**
- Create: `app/api/orders/route.ts` (POST place)
- Create: `app/api/orders/route.ts` GET (customer's own list) or `app/api/orders/[id]/route.ts` (GET own detail)
- Create: `hooks/use-orders.ts` (customer part: `usePlaceOrder`, `useMyOrders`, `useMyOrder`)
- Modify: `components/shopper/cart-checkout.tsx` (+ `app/(shop)/checkout/page.tsx`) — call `usePlaceOrder` on "Place order" with a client-generated `idempotencyKey`; on success route to the order detail; the customer order-history screen reads `useMyOrders`.
- Test: `tests/e2e/orders.spec.ts` (customer cases), `tests/unit/orders-route.test.ts`

**Interfaces:**
- Consumes: `services/orders.ts` (Task 4). `withApi` maps `HttpError`/`ZodError` to status.
- Produces: `POST /api/orders` → `placeOrder(getCurrentUser(), body)`; customer GET routes scoped to the session.

- [ ] **Step 1: Write failing tests** — route unit test: POST with a non-customer session → 401/403; POST with an unknown/extra price field → the stored total ignores it (mock service call shape). e2e: a logged-in customer places a cart and gets an order with server totals; a second submit with the same idempotency key does not create a second order.
- [ ] **Step 2: Run — verify fail.**
- [ ] **Step 3: Implement** the route(s) + hook + checkout wiring (generate `idempotencyKey` once per checkout attempt; disable the button while pending).
- [ ] **Step 4: Run — verify pass** (unit; e2e on 3101).
- [ ] **Step 5: Commit.**

---

### Task 6: Admin API + Orders UI wiring

**Files:**
- Create: `app/api/admin/orders/route.ts` (GET list, `requirePermission('orders','read')`)
- Create: `app/api/admin/orders/[id]/route.ts` (GET detail)
- Create: `app/api/admin/orders/[id]/transition/route.ts` (POST `{ to, reason? }`, `requirePermission('orders','update')`)
- Modify: `hooks/use-orders.ts` (admin part: `useOrders`, `useOrder`, `useTransitionOrder`)
- Modify: `app/internal/orders/page.tsx`, `app/internal/orders/[id]/page.tsx` (+ its `_components`) — read real orders; status action buttons call `useTransitionOrder`; buttons shown per the allowed-transition map.
- Modify: `constants/query-keys.ts` — add `orders` keys.
- Test: `tests/e2e/orders.spec.ts` (admin cases), `tests/unit/orders-admin-route.test.ts`

**Interfaces:**
- Consumes: `services/orders.ts` (Task 4), `requirePermission` / `requireInternal`.
- Produces: admin list/detail/transition endpoints + hooks.

- [ ] **Step 1: Write failing tests** — admin-route unit: a non-`orders` actor is refused (403); a legal transition calls the service; an illegal `to` → 400. e2e: an `orders`-permitted staff user sees the placed order from Task 5's e2e, confirms it, marks out-for-delivery, marks delivered; each step shows the new status; an illegal action isn't offered.
- [ ] **Step 2: Run — verify fail.**
- [ ] **Step 3: Implement** routes, hooks, and swap the two admin Orders screens from the demo store to real data. Keep the existing components; change only the data source + action handlers.
- [ ] **Step 4: Run — verify pass** (unit; e2e on 3101).
- [ ] **Step 5: Commit.**

---

### Task 7: Full lifecycle e2e + suite green

**Files:**
- Modify: `tests/e2e/orders.spec.ts`

- [ ] **Step 1:** One end-to-end spec: customer places → order appears in admin → `confirm` → `out_for_delivery` → `delivered`, asserting status + that an `OrderEvent` exists at each step (via an admin detail read); a cancel path restores stock.
- [ ] **Step 2: Run — verify fail** if any gap remains; fix in the owning task.
- [ ] **Step 3:** Run the full unit suite + `tsc --noEmit`; both green.
- [ ] **Step 4: Commit.**

---

## Self-review notes

- **Spec coverage:** place-to-DB (T2–T5), status transitions + events + audit (T1,T3,T4,T6), admin UI (T6), customer reads (T5), notification seam = the transition methods in `services/orders.ts` (T4) — present, no dispatcher built. ✔
- **Review Focus → tests:** idempotency (T3,T5), oversell/concurrency (T3), illegal transition (T1,T4,T6), price tampering (T2,T5), cross-customer/RBAC (T4,T5,T6). ✔
- **Deferred as Rulings for the executor:** exact store-discount / special-discount handling in `priceOrder` (v1 keeps to what the DB provides without new config); the precise customer-placement guard; how much of `app/internal/orders/[id]/_components` must change vs. stays. These are flagged in the design's "left to the builder".
