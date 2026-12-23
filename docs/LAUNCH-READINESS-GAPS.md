# Launch-Readiness Gaps — Phase 1

_Audited 2026-12-23 against `docs/Meat-Shop-Platform-Specification-v6.docx` (Phase-1 "Included in PHP 500,000" scope). Covers what is built, what is prototype-only, and what must be done to launch one branch._

## TL;DR

The app has **two parallel systems that are not wired together**:

1. **Prototype layer** — the shopper checkout, Order Desk, and the whole rider app run on an in-browser `localStorage` store (`contexts/store.tsx` + `lib/logic.ts`). Feature-rich and polished, but **nothing is persisted**: it resets with demo seed, payments are faked, GPS/photos are simulated, and there is no server enforcement.
2. **Real Prisma spine** — the only true Route→Service→Prisma path (`services/orders.ts`, `lib/orders/*`, `app/api/admin/orders/**`). It is thin: it implements only `placed → confirmed → out_for_delivery → delivered` plus cancel. **Only cancel-with-stock-release is wired end to end.**

The admin master-data side **is** real and DB-backed (catalog, categories, cuts, products + iBS import, inventory, receiving, suppliers, settings, platform-owner modules/limits, audit log, order notifications).

**So the launch work is not "finish five half-built features" — it is "promote the prototype order/checkout/rider/order-desk flows onto the backend, and add a payment gateway."**

---

## Area-by-area audit

### 1. Checkout (shopper)
Built UI: fulfillment choice, delivery/pickup slots, address + rider notes, cold-chain notice, voucher entry, payment selection, terms, confirmation screen with order number — all complete.

Gaps:
- On submit it calls `lib/logic.ts` `placeOrder`, which writes to `localStorage` only. It **never calls `/api/orders`** → no persisted order, no server-side stock reservation.
- Payment is a **demo sheet** ("no real money is charged").
- Tax is not itemized (only a "VAT inclusive" note).

### 2. Order Desk (staff)
10 of 12 capabilities exist **prototype-only** (not persisted): live board + sound alert, auto-confirm, reject-with-reason, edit/short-pick, **actual-weight entry at packing** with tolerance, mark-unavailable/substitution, **Mark Ready**, **assign rider**, **pickup QR/PIN handover**, print pick list.

Real DB spine covers only: confirm, out-for-delivery, delivered, and **cancel + stock release** (the one fully-wired feature).

Also: reject-reason list is static seed, not admin-editable; QR scan is simulated.

### 3. Rider app
7 of 12 journeys work **in simulation** (offer→accept→pickup→deliver→proof→COD→fail/return→earnings, insulated-bag confirmation).

Gaps:
- **No real authentication** (demo name-picker).
- **No backend persistence** — the `Rider` and `ProofOfDelivery` Prisma tables are never read or written.
- **No device GPS** — rider position is a faked branch→drop interpolation; no `navigator.geolocation`.
- Proof-of-delivery photo is simulated (no camera/upload).
- "Masked" call is a raw `tel:` to the customer's real number.

### 4. Delivery zones & fees
Phase-1 essentials work on the demo layer: one radius zone + flat fee, fee shown before payment, zone + amount stored on the order.

Gaps on the authoritative server path:
- **Distance fee is base-only** — `perKmCents` ignored; order-value tiers fall through to base (`lib/orders/pricing.ts`).
- **Cold-chain max-delivery time is hardcoded `false`** in `prisma/helper/order.ts`; no slot/rider gating on it.
- Delivery-pause flag + per-zone operating hours have **no DB backing** (demo store only).
- The exact fee rule is **not snapshotted** on the order (only zone FK + amount).

### 5. Product page (shopper)
Read-only catalog. **Ordering is disabled** ("Online ordering opens soon"). No weight selection, no custom weight, no estimated total, no "final price at weighing" note, no fresh/frozen label on the shopper page.

The schema + admin fully support weight choices, cut options (with fee types) and storage type — only the shopper page is the fixed-weight interim.

---

## Launch-critical work (ordered)

1. **Payment gateway** — integrate PayMongo (GCash / Maya / card) + COD / pay-at-pickup, with webhook handling and refund-in-dashboard at launch. Not integrated today.
2. **Wire checkout to the real backend** — replace the `localStorage` `placeOrder` with `/api/orders` → `services/orders.ts`: persisted order, server-side stock reservation, real payment, itemized tax.
3. **Complete the server order state machine** — add `ready`, `collected`, `reject-with-reason`, actual-weight entry, rider assignment, and substitution to the Prisma spine. The Order Desk UI for these already exists; it needs a backend.
4. **Rider app for production** — real auth, persist jobs/location/proof to Prisma, device GPS + live tracking (incl. the shopper's rider-on-map view), proof-of-delivery upload, masked contact.
5. **Delivery-fee server completeness** — distance math, cold-chain gating, delivery-pause flag, and a fee-rule snapshot on the order.
6. **Shopper product page** — enable ordering: weight choice (fixed packs for v1), cut selection with correct fee type, estimated total + weighing note, fresh/frozen label.

---

## Open client decisions (confirm before/at launch)

- Budget trade-offs from the spec: refunds done by hand in the gateway dashboard; staff phone the shopper for unavailable items; branch phone number shown instead of support chat.
- Confirm example values: weight tolerance (±10%) and maximum delivery time for meat (60 min).

## Deferred to Phase 2 (not needed for launch)

Multi-branch/city management UI, custom-role permission matrix, price lists by city/channel, vouchers/loyalty/campaigns, support chat, in-app substitution approval, scheduled delivery slots, auto-dispatch + rider payouts, batch/expiry tracking, advanced reports, SMS notifications, help center, Purchase Orders / Walk-in / Phone orders / Phone OTP (modules OFF at launch).

## Minor follow-ups from the Dec-23 orders + notifications slice

- Out-for-delivery email is logged internally as `order_confirmation` (cosmetic).
- `/api/admin/orders` with a bad `status`/`branchId` query returns 500 instead of 400.
- Order-number collision → unmapped 500 (~1 in 9000 same-millisecond).
- `NotificationRow` client type has `Date` fields that arrive as strings over JSON (type-only).
