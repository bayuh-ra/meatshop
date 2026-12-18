# Receiving: approval step, receipt photo, produced date and new look

Date: 2026-12-17 · Author: Claude (for Hannah) · Status: approved by Hannah on 2026-12-17 (after a builder check)

## 1. Why

The client sent a reference design for the Receiving page (three screenshots, 2026-12-17). It adds:

- an approval step for large deliveries, so stock from an expensive delivery is not on sale until someone checks it;
- a photo of the supplier's delivery receipt, so the paper can be checked later;
- a produced date per lot, so staff can see how fresh a lot is (produced → expiry bar, "44 days left", "Expired");
- a clearer page: deliveries waiting for approval on top, then the full delivery history.

**This changes the approved spec** `2026-12-15-customers-pricing-inventory-design.md` §5 point 5 ("Receiving posts straight away;
no approval step, no receipt photo"). Hannah chose to include both on 2026-12-17. The supervisor should be told.

## 2. Decisions Hannah made

| Question | Answer |
|---|---|
| Scope | Everything in the reference: approval, receipt photo, produced date and the new look. |
| Who may approve | Decided by roles: a new **Approve** permission on Inventory, given to roles on the Roles screen. |
| The approval limit | Admins can change it. |
| How to build | Two stages (§6). Stage 1 needs no migration; stage 2 has the one migration. |

## 3. Goals, non-goals, anti-goals

Goals

- Deliveries whose total cost is **over** the limit are saved as *Awaiting approval* and add no stock until approved.
- People whose role has Inventory → Approve can approve (stock is added then) or reject (stock never added).
- The Receiving page looks like the reference on desktop and phone, in our theme tokens (no hex colours).
- A receipt photo can be attached when receiving and viewed in the delivery panel. (Stage 2)
- Each lot can carry a produced date, shown as a freshness bar. (Stage 2)

Non-goals

- Editing a delivery after it is saved. A rejected delivery is received again as a new one.
- Partial approval (approving some lines). It is the whole delivery or nothing.
- Approval for transfers, counts or adjustments.
- Per-branch limits (one shop-wide amount; §5.3).

Anti-goals (a failure even if it "works")

- Stock from an awaiting or rejected delivery is ever on hand, sellable, counted or transferable.
- A delivery is posted twice (two people press Approve at once).
- Someone without Approve, or from another branch, can approve by calling the API directly.
- Receipt photos are reachable by anyone with the link (they show supplier prices).

## 4. How it works today

- `services/inventory/receiving.ts` `receiveStock` saves the receiving with status `posted` (default in `insertReceiving`), inserts
  each line, and calls `addStock` per line (one batch + one `receiving` movement), in one transaction.
- The schema already has: `ReceivingStatus { posted, awaiting_approval, rejected }`, `Receiving.approvedById`,
  `Receiving.photoKey`. Nothing uses them yet.
- Permissions: modules × actions (`create/read/update/delete`), seeded from `prisma/seed-data.ts`. The seed makes a permission for
  **every** module × action pair. The Roles and Permissions screens already show "–" for a pair with no permission row.
- Shop-wide settings: `findShopSetting` / `saveShopSetting` (`prisma/helper/setting.ts`), used by weight choices.
- Photos: `lib/storage.ts` uploads to the **public** `catalog-images` bucket only.
- The Receiving tab (`receiving-tab.tsx`) lists the newest 200 deliveries grouped by day; tapping one opens `ReceivingSheet`.

## 5. Design

### 5.1 Approve permission

- Add action `approve` ("Approve") to `ACTIONS`, but create its permission **only for the `inventory` module** (a small
  `EXTRA_ACTIONS = { inventory: ['approve'] }` list in seed-data; the seed and `expandGrants` skip other module × approve pairs).
  Other modules show "–" in the Approve column.
- Default grants: Super Admin and Admin get it (their "all" grants). Branch Manager and the others do not; admins tick it per role.
- The seed is additive and re-runnable (`pnpm exec prisma db seed`); it never removes grants. Running it touches the dev DB, so ask first.

### 5.2 Receiving with approval

- `receiveStock` works out the delivery total (`qtyCostCents` per line, the same sum the list shows) **before** writing.
- Total **≤ limit**: as today — status `posted`, batches and movements written.
- Total **> limit**: status `awaiting_approval`; lines are saved, **no** batches, **no** movements. The response says which happened so
  the Receive page can say "Saved. Waiting for approval because it is over ₱20,000."
- Receiving still needs Inventory → Create. Approve is not needed to *receive* a large delivery.

**Approve** — `POST /api/admin/inventory/receivings/[id]/approve`, needs Inventory → Approve.

- In one transaction: lock the receiving row (`SELECT … FOR UPDATE`), check it is still `awaiting_approval` (else 409
  "Already approved/rejected"), check branch access (`canAccessBranch`, own-branch roles only their branch), then call `addStock`
  for each line in `branchProductId` order (same lock order as today), set `status = posted`, `approvedById = actor`.
- Movements are created at approval time, so their `createdAt` is the "Posted to stock" time shown in the panel.
- Expiry dates in the past at approval: allowed (the lot goes in as expired and shows "Expired"), with a warning in the confirm
  dialog: "2 lots are already expired."
- The approver may be the person who received it (the permission decides; Hannah, 2026-12-17).

**Reject** — `POST /api/admin/inventory/receivings/[id]/reject` with `{ reason }` (required, 3–200 characters), needs Inventory → Approve.

- Same lock and checks; set `status = rejected`, `approvedById = actor` (the person who decided). No stock change.
- The reason is stored in stage 1 as an audit log row (`entity: 'receiving'`, `action: 'reject'`, `detail: reason`) and shown in
  the panel; stage 2 moves it to its own column (§5.6).

Everything that reads stock already reads batches only, so awaiting and rejected deliveries never count as stock. Tests must prove it.

**Waiting deliveries and physical counts (Hannah, 2026-12-17: option A).** Awaiting goods are already on the shelf but not in
stock, so counting them would add them once by count correction and again on approval. Therefore:

- **Start count is blocked** while the branch has any awaiting delivery: 409 "Approve or reject the 2 waiting deliveries first
  (Mintal Poultry Dressing, Bansalan Hog Raisers)." The Count tab shows the same message instead of the Start button.
- **Approve is blocked while a count is in progress** at that branch: 409 "Finish the physical count first." (Checked
  2026-12-17: `completeCount` corrects against the snapshot taken at Start, so stock approved mid-count and also counted on the
  shelf would be added twice.) Reject stays allowed, since it adds nothing. Deliveries received during a count are saved as
  awaiting as usual and wait until the count is done.
- **Transfers:** no block. The Send/Request page shows a warning: "2 deliveries at this branch are waiting for approval. Their items
  are not in stock yet."

### 5.3 The approval limit

- One shop-wide setting `receiving_approval_over_cents`, default **2,000,000** (₱20,000). Stored with `saveShopSetting`; no migration.
- `GET/PUT /api/admin/inventory/approval-limit`. PUT needs Inventory → Update **and** an all-branches actor
  (`actorRank(actor) >= SCOPE_RANK.all_branches`), like branch master data. Value: whole pesos, 0–10,000,000. 0 means every
  delivery needs approval.
- Shown on the Receiving page under "Awaiting approval": "Over ₱20,000. Stock is added once approved." (text only).
- Changed in **Settings → Inventory → Direct Receiving manager approval above** (Hannah, Dec 18): that row reads and saves
  this setting; it is Global only (City/Branch show it read-only). The rest of Settings is still the demo store. A new limit
  applies to deliveries received after the change.

### 5.4 Receiving page (desktop and phone)

Header (existing `inventory-manager` header): eyebrow "<branch> · Supplier deliveries straight into stock", title, actions
**Export** (CSV of the filtered history, `toCsv`) and **Receive delivery** (links to the existing Receive page). The Receiving
tab shows a count badge of awaiting deliveries.

**Awaiting approval** (only when there are any): one card per delivery — supplier, total, "DR no. · date time · received by",
items as "72 kg Beef Brisket · 58 kg Pork Chop", **View details →**, and for people with Approve: **Reject** (outline) and
**Approve & post to stock** (dark). Three cards per row on desktop, one per row on phone.

**Delivery history** card:

- Search (DR/RCV number, receipt no., supplier, product name), **All suppliers** select, status tabs with counts
  *All / Posted / Awaiting / Rejected*.
- Table columns: Received, DR no., Supplier, Items ("Pork Chop, Pork Pata +1"), Value, Received by, Status pill
  (Posted green, Awaiting amber, Rejected red). Tapping a row opens the panel. Phone: stacked rows like today.
- `PageBar` at the bottom ("Showing 1–10 of 124 deliveries"), 10 rows by default. **This replaces the grouping by day**: Hannah confirmed on
  2026-12-17 that the flat table replaces the fold-open days.
- The list still loads the newest 200 deliveries (counts are over those). The service adds `status`, the product names, and
  `approvedByName`.

**Delivery panel** (`ReceivingSheet`, right side, full screen on phone):

- Top: DR no. + status pill, supplier (Oswald title), "Received Dec 7, 12:18 PM by Liza P.", close button.
- Delivery receipt: the photo thumbnail ("tap to view full size") or "No photo". (Stage 2; stage 1 shows nothing.)
- "3 items": per line — photo, name, code · category, line total, "30 kg × ₱309.63/kg"; under it a lot box: lot chip (batch code
  or "No lot code"), status chip (**Fresh · 44 days left** green / **Expires soon · 3 days left** amber at ≤ 3 days /
  **Expired** red), a bar from start date to expiry with a marker for today, "Produced Dec 1" (stage 2; stage 1 says
  "Received Dec 1") and "Expires Jan 30".
- Notes, then (if rejected) "Rejected by X: reason".
- Footer: "Total value ₱23,507.96" (red Oswald), and "Posted to stock · Dec 7, 12:40 PM" / "Waiting for approval" /
  "Rejected · Dec 7". People with Approve also get Reject / Approve & post to stock here when it is awaiting.

### 5.5 Receipt photo (stage 2)

- New storage location for receipts, never public (a private bucket `receipts` if Neon Object Storage supports one, else a
  private folder only the server reads), path `<branchId>/<receivingId>.<ext>`. jpg/png/webp, ≤ 4 MB, type checked from the
  bytes (`detectImageType`), same as catalog photos.
- The Receive page gets an optional "Photo of receipt" field (file picker; phones offer the camera through the picker).
  Uploaded with the delivery (multipart) or right after it is saved — builder's call.
- Viewing (Claude's call, 2026-12-17): the photo is **streamed through an API route** `GET /receivings/[id]/photo` that checks
  inventory read + branch access. No public or signed link exists, so this works whatever the storage provider supports.
- Rejected or not, the photo is kept.

### 5.6 Produced date and reject reason (stage 2 — the one migration)

Migration `receiving_produced_date`:

- `receiving_lines.produced_date DATE NULL` and `inventory_batches.produced_date DATE NULL` (copied when the batch is made).
- `receivings.decided_at TIMESTAMPTZ NULL` and `receivings.reject_reason TEXT NULL` (move the stage-1 audit-log reason here; keep
  the audit row too).
- All nullable, no backfill; old rows show "Received <date>" as the bar's start. Rollback: drop the four columns (no data elsewhere
  depends on them). Run on the dev DB only after Hannah approves.
- Receive page: optional "Produced" date per line; must be on or before the received date and before the expiry date.

### 5.7 Receive page fields (Hannah's reference, 2026-12-17)

Staff weigh or count on arrival and enter **one** amount per product: what they actually received (no separate "receipt says"
amount; the receipt photo is for comparing). The existing Receive stock page keeps its scan/search box and gains only what the
reference has and it lacks:

- Supplier, supplier delivery receipt no., **Photo of the delivery receipt** (stage 2), notes.
- Per line: product, quantity, cost per unit, batch / lot no., **Produced / slaughter date** (stage 2), expiry date.
- Total value box with the rule under it: "Up to ₱20,000: stock is added right away." When the total is over the limit it changes
  to "Over ₱20,000: saved for approval, stock is added once approved." and the button reads **Save for approval** instead of
  **Post to stock**.

## 6. Stages

**Stage 1 (no migration):** §5.1, §5.2, §5.3, §5.4 (without photo and produced date), tests, canvas design first.
**Stage 2 (one migration):** §5.5 and §5.6, tests.

Each stage: design on the canvas → Hannah's OK → build → `pnpm test`, `tsc`, lint, `pnpm test:db` on the test branch, on-screen
check → commit only on Hannah's OK.

## 7. Approaches considered

- **A. Two stages (picked).** Stage 1 is testable with real deliveries early; the risky migration ships alone.
- B. All at once — same total time, nothing testable until the end, one big diff.
- C. Look, then approval, then photo/produced — safest, but the history table and cards get built twice.

## 8. Tests (both stages)

- Service (Prisma mocked): over / at / under the limit; approve adds batches + movements once; second approve → 409; reject adds
  nothing; no Approve → 403; other branch → 403; reject without reason → 400; limit save needs all-branches.
- DB tests (Neon test branch): awaiting delivery is not on hand, not in stock levels, not transferable; Start count blocked while one
  waits; Approve blocked while a count is in progress; two approves at
  once post once; approve after a reject → 409.
- Route tests for the new endpoints; seed test that `approve` exists only for inventory.
- e2e: receive over the limit → card appears → approve → on hand goes up.

## 9. Left to the builder

Exact component split, query keys, CSV columns, whether the receipt uploads with the save or after it, and copy wording within the
reference's tone.
