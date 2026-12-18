# Receiving approval — Stage 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliveries over a shop-wide limit wait for someone with Inventory → Approve before their stock is added; the Receiving
page is rebuilt to the client's reference (awaiting cards, flat history table, delivery panel).

**Architecture:** Same layers as every inventory feature (schema → route → service → prisma helper → hook). `receiveStock` decides
`posted` vs `awaiting_approval` from the delivery total; new `approveReceiving` / `rejectReceiving` services post or close a waiting
delivery in one locked transaction. No migration: the statuses and `approvedById` already exist; the limit is a shop setting;
the reject reason goes to `audit_logs`.

**Tech Stack:** Next.js 16 App Router, React 19, Prisma 7 (Neon), Zod 4, TanStack Query, Tailwind v4 + shadcn, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-17-receiving-approval-design.md` (§5.1–5.4, §5.7 without photo/produced date). Stage 2
(§5.5, §5.6) is a separate plan.

## Global Constraints

- Layers and naming as in `CLAUDE.md`; server code uses relative imports; `lib/` files tested by Vitest use relative imports.
- No hex colours in new or touched components; tokens only. `font-display!` on h1–h4.
- Wording: "Login", never "POS". Comments short and plain.
- Limit key `receiving_approval_over_cents`, default `2000000` (₱20,000). "Over" is strictly greater: ₱20,000.00 posts.
- Limit range: whole pesos 0–10,000,000. Changing it needs Inventory → Update **and** `actorRank(actor) >= SCOPE_RANK.all_branches`.
- Action key `approve`, name `Approve`, permission rows only for module `inventory`.
- Reject reason: required, trimmed, 3–200 characters.
- Copy (exact): "Approve or reject the {n} waiting deliveries first ({suppliers})." · "Finish or cancel the physical count first." ·
  "Already approved or rejected" · "{n} deliveries at this branch are waiting for approval. Their items are not in stock yet." ·
  "Up to ₱20,000: stock is added right away." · "Over ₱20,000: saved for approval, stock is added once approved."
  (₱ amounts follow the current limit; singular "delivery" when n = 1).
- **No commits per task.** Hannah approves one commit at the end (CLAUDE.md). Running the seed writes to the dev DB: ask first.
- Checks: `pnpm test`, `pnpm exec tsc --noEmit | grep -v '^\.next'`, `pnpm exec eslint <paths>`, `pnpm test:db <files>` (Neon test
  branch only), on-screen check on :3100 with a temporary stubbed page (never stop the dev server).

## Review Focus

1. **Total exactly at the limit** (₱20,000.00) → posted at once; ₱20,000.01 → awaiting. Pinned in Task 3.
2. **Two people press Approve at the same moment** → stock added once, the second gets 409. Pinned in Task 4 (DB test).
3. **A product on a waiting delivery is removed from the branch before approval** → approval fails as a whole with a 400 naming the
   product; nothing half-posted. Pinned in Task 4 (DB test).
4. **The limit is raised while deliveries wait** → they stay waiting (status is decided at receive time). Pinned in Task 3.
5. **Branch staff whose role has Approve open another branch's delivery** → 403 on approve and reject. Pinned in Task 4.

---

### Task 1: Canvas design of the Receiving page (Hannah's OK before Task 8)

**Files:** scratchpad generator `…/scratchpad/stock-body.cjs` (`receiving(m)`), canvas boards `Receiving`, `ReceivingPhone`, new
`ReceivingPanel` (desktop panel open) on artifact `39981cb6-302b-4ccf-8ea1-12498d50d336`.

- [ ] **Step 1:** Replace `receiving(m)` with the reference layout: header (eyebrow, title, Export, Receive delivery), tab badge,
  "Awaiting approval" cards (3 per row desktop / 1 phone) with "Over ₱20,000. Stock is added once approved." and a Change link,
  "Delivery history" card (search, All suppliers, status tabs with counts, table columns per spec §5.4, page bar), phone stacked rows.
  Add a Reject dialog (reason field) and an Approve confirm with the "lots already expired" warning.
- [ ] **Step 2:** Add board `ReceivingPanel`: the delivery panel per spec §5.4 (lot chip, freshness chip and bar Received → Expires,
  notes, footer total and posted line; Reject / Approve in the footer when awaiting).
- [ ] **Step 3:** Run the generator dry run (holes resolve, tags balance); `list_files` then `publish_files` (patch).
- [ ] **Step 4:** Ask Hannah to approve the look. Tasks 2–7 may proceed meanwhile; Tasks 8–10 wait for the OK.

### Task 2: Approve permission (inventory only)

**Files:**
- Modify: `prisma/seed-data.ts` (`ActionKey`, `ACTIONS`, new `ACTION_MODULES`, `expandGrants`), `prisma/seed.ts:36-48`
- Modify: `services/access/permissions.ts` (`createPermission`)
- Test: `tests/unit/seed-data.test.ts`, `tests/unit/permissions-service.test.ts` (or the existing permissions test file)

**Interfaces:**
- Produces: `ActionKey = 'create' | 'read' | 'update' | 'delete' | 'approve'`;
  `ACTION_MODULES: Partial<Record<ActionKey, string[]>> = { approve: ['inventory'] }`;
  `actionAppliesTo(actionKey: string, moduleKey: string): boolean` (exported from seed-data).

- [ ] **Step 1: Failing tests** in `seed-data.test.ts`:
  - rename "seeds exactly create, read, update, delete" → expects `['create','read','update','delete','approve']`.
  - `it('makes approve a permission of inventory only')`: `expect(pairs('Admin')).toContain('inventory:approve')`;
    `expect(pairs('Admin')).not.toContain('orders:approve')`; `expect(actionAppliesTo('approve','branches')).toBe(false)`.
  - `it('does not give Branch Manager approve by default')`: `expect(pairs('Branch Manager')).not.toContain('inventory:approve')`.
  - `it('refuses an approve grant on another module')`: `expect(() => expandGrants({ orders: ['approve'] }, MODULES, ACTIONS)).toThrow()`.
  - Permission service: `createPermission` with an `approve` action on a non-inventory module → 400 `{ actionId: [...] }`.
- [ ] **Step 2:** `pnpm exec vitest run tests/unit/seed-data.test.ts` → FAIL.
- [ ] **Step 3:** Implement: add the action; `expandGrants` and the seed's permission loop skip pairs where
  `!actionAppliesTo(a, m)`; `createPermission` throws `invalid('actionId', 'Approve only applies to Inventory')`.
- [ ] **Step 4:** Run the tests → PASS; `tsc` clean.
- [ ] **Step 5:** Ask Hannah before `pnpm exec prisma db seed` (dev DB, additive). After it runs, the Roles screen shows an Approve
  column with a checkbox only on Inventory.

### Task 3: Approval limit + receiving decides the status

**Files:**
- Create: `lib/receiving-approval.ts`, `services/inventory/approval-limit.ts`, `app/api/admin/inventory/approval-limit/route.ts`
- Modify: `schema/inventory.ts` (`approvalLimitSchema`), `prisma/helper/inventory.ts` (`insertReceiving` takes `status`),
  `services/inventory/receiving.ts` (`receiveStock`), `types/inventory.ts`
- Test: `tests/unit/receiving-approval.test.ts`, `tests/unit/approval-limit.test.ts`, `tests/db/inventory-receiving.db.test.ts`

**Interfaces:**
- Produces: `needsApproval(totalCents: number, limitCents: number): boolean` (`totalCents > limitCents`);
  `APPROVAL_LIMIT_KEY = 'receiving_approval_over_cents'`, `DEFAULT_APPROVAL_LIMIT_CENTS = 2_000_000`;
  `getApprovalLimitCents(): Promise<number>`; `saveApprovalLimit(actor, input: { limit: string }): Promise<{ limitCents: number }>`;
  route `GET → { limitCents }` (inventory read), `PUT { limit } → { limitCents }`;
  `receiveStock(...)` now returns `{ id, number, status: 'posted' | 'awaiting_approval' }`;
  type `ReceivingStatus = 'posted' | 'awaiting_approval' | 'rejected'` and `RECEIVING_STATUS_LABEL` in `types/inventory.ts`.

- [ ] **Step 1: Failing tests:**
  - `needsApproval(2_000_000, 2_000_000) === false`; `needsApproval(2_000_001, 2_000_000) === true`; `needsApproval(1, 0) === true`.
  - `saveApprovalLimit`: branch_staff → 403; admin with `'25000'` → `{ limitCents: 2_500_000 }`; `'-1'`, `'10000001'`, `'1.5'` → 400.
  - `getApprovalLimitCents()` with no saved row → `2_000_000`; with a malformed saved value → `2_000_000`.
  - DB: a delivery totalling ₱20,000.00 → `posted`, batches exist; one totalling ₱20,000.01 → `awaiting_approval`, **no**
    batches, **no** movements, `listStockLevels` on hand unchanged; after saving a higher limit, that delivery is still awaiting.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. `receiveStock` sums `qtyCostCents` over the lines before the transaction, reads the limit, and inside the
  transaction inserts the receiving with the status and lines; `addStock` runs only when posted.
- [ ] **Step 4:** `pnpm exec vitest run` on the unit files and `pnpm test:db tests/db/inventory-receiving.db.test.ts` → PASS.

### Task 4: Approve and reject

**Files:**
- Modify: `prisma/helper/inventory.ts` (`lockReceiving`, `updateReceivingDecision`, `findReceivingLinesForPosting`,
  `countInProgressCounts`), `services/inventory/receiving.ts`, `schema/inventory.ts` (`rejectReceivingSchema`)
- Create: `app/api/admin/inventory/receivings/[id]/approve/route.ts`, `.../[id]/reject/route.ts`
- Test: `tests/unit/receiving-decision-route.test.ts`, `tests/db/inventory-receiving.db.test.ts`

**Interfaces:**
- Consumes: `addStock` (`services/inventory/stock.ts`), `canAccessBranch`.
- Produces: `approveReceiving(actor, id): Promise<{ id: string; status: 'posted' }>`;
  `rejectReceiving(actor, id, input: { reason: string }): Promise<{ id: string; status: 'rejected' }>`;
  both routes `requirePermission('inventory', 'approve')`, `idSchema.parse` the id.

- [ ] **Step 1: Failing tests:**
  - Routes: need `inventory:approve`; bad id → 400; reject without reason / reason `'ab'` → 400.
  - DB: approve → status posted, `approvedById` = actor, one batch + one `receiving` movement per line, movements carry
    `receivingId`; approve again → 409 "Already approved or rejected"; reject → status rejected, audit row
    `{ entity: 'receiving', action: 'reject', detail: reason }`, no batches; approve after reject → 409;
    two `approveReceiving` calls in `Promise.allSettled` → exactly one fulfilled, batches count = line count;
    staff of branch B → 403 on both; an in-progress count at the branch → approve 409 "Finish or cancel the physical count first.",
    reject still works; a line whose branch product was deleted → 400, status still awaiting, no batches.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement in one `prisma.$transaction(…, TX_OPTIONS)`: `lockReceiving` (`SELECT … FOR UPDATE`) → 404 / branch check
  → status check → (approve only) count check → `addStock` per line in `branchProductId` order with `userId: actor.id`,
  `refs: { receivingId }` → `updateReceivingDecision`. Reject writes the audit row in the same transaction.
- [ ] **Step 4:** Run → PASS.

### Task 5: Block counts while deliveries wait

**Files:** Modify `services/inventory/physical-counts.ts` (`startCount`), `prisma/helper/inventory.ts` (`findAwaitingSuppliers`).
Test: `tests/db/inventory-physical-count.db.test.ts`.

**Interfaces:** Produces `findAwaitingSuppliers(tx, branchId): Promise<string[]>` (supplier names, "No supplier" for null).

- [ ] **Step 1: Failing DB test:** with one awaiting delivery, `startCount` → 409 with the exact copy naming the supplier; after
  approving it, `startCount` succeeds.
- [ ] **Step 2:** Run → FAIL. **Step 3:** check inside the existing transaction after `lockCountStart`. **Step 4:** Run → PASS.

### Task 6: Receiving list and detail data

**Files:** Modify `services/inventory/receiving.ts` (`listReceivings`, `getReceiving`), `prisma/helper/inventory.ts`
(`findReceivings`, `findAwaitingReceivings`, `findReceiving`), `types/inventory.ts`. Test: `tests/unit/receiving-detail.test.ts`,
`tests/db/inventory-receiving.db.test.ts`.

**Interfaces:**
- Produces `ReceivingRow` + `status: ReceivingStatus`, `items: { name: string; quantity: number; unit: ProductUnit }[]`,
  `decidedByName: string | null`; `listReceivings` returns `{ receivings, awaiting, suppliers, limitCents }` where `awaiting` is
  every awaiting delivery of the branch (no 200 cap, oldest first) and `receivings` the newest 200 of any status;
  `ReceivingDetail` + `postedAt: string | null` (earliest movement `createdAt` of that receiving), `rejectReason: string | null`
  (latest reject audit row), `lines[].receivedDay: string` ('YYYY-MM-DD' Manila of `receivedAt`, the bar's start in stage 1).

- [ ] **Step 1: Failing tests:** list rows carry status and item names; `awaiting` includes a waiting delivery older than the newest
  200; detail of a rejected delivery has `rejectReason`; detail of a posted one has `postedAt`.
- [ ] **Step 2–4:** fail → implement → pass.

### Task 7: Hooks and freshness helper

**Files:** Modify `hooks/use-inventory.ts`; Create `lib/freshness.ts`, `tests/unit/freshness.test.ts`, `hooks/use-approval-limit.ts`.

**Interfaces:**
- Produces `useApproveReceiving()`, `useRejectReceiving()` (both refresh `queryKeys.inventory`), `useApprovalLimit()`,
  `useSaveApprovalLimit()`;
  `freshness(startDay: string, expiryDay: string, today: string): { tone: 'fresh' | 'soon' | 'expired'; label: string; percent: number }`.
- [ ] **Step 1: Failing tests:** today after expiry → `{ tone: 'expired', label: 'Expired', percent: 100 }`; 44 days left →
  `'Fresh · 44 days left'`; 3 days left → `{ tone: 'soon', label: 'Expires soon · 3 days left' }`; 1 day → `'1 day left'`;
  expiry today → `'Expires today'`, tone soon; percent clamps 0–100 when today is before the start.
- [ ] **Step 2–4:** fail → implement → pass.

### Task 8: Receiving page and panel (after Task 1 OK)

**Files:**
- Modify: `app/internal/inventory/page.tsx` (`approve` perm), `_components/inventory-manager.tsx` (perms type, eyebrow
  "<branch> · Supplier deliveries straight into stock" on this tab, Receiving tab badge = `awaiting.length`),
  `_components/receiving-tab.tsx` (rewrite), `_components/receiving-sheet.tsx`
- Create: `_components/awaiting-cards.tsx`, `_components/receiving-history.tsx`, `_components/receiving-decision-dialogs.tsx`
  (`RejectDialog`, `ApproveDialog`), `_components/approval-limit-dialog.tsx`
- Test: `tests/e2e/inventory.spec.ts`

**Interfaces:** Consumes Task 6 data and Task 7 hooks; reuses `usePages`/`PageBar`, `FilterChips`, `ProductThumb`, `toCsv`.

- [ ] **Step 1:** Build to the approved canvas. History: flat table, filters (search incl. product names, supplier select, status
  tabs with counts), `PageBar`, tap row → panel. Cards show buttons only with `perms.approve`. Change link only when the page
  says the actor is all-branches (pass `canChangeLimit` from `page.tsx`: `can(update) && actorRank >= all_branches`).
  Panel: status pill, lot box with `freshness(line.receivedDay, line.expiryDate, today)`, notes, "Rejected by X: reason",
  footer total + `postedAt` line, and Reject / Approve in the footer when awaiting and `perms.approve`. `ApproveDialog` warns
  "{n} lots are already expired." when any line's expiry is before today.
- [ ] **Step 2:** Export: CSV of the filtered history — Received, RCV no., Receipt no., Supplier, Items, Value (₱), Received by, Status.
- [ ] **Step 3:** e2e (update, don't run without Hannah's OK): the existing receive test still finds its delivery
  (`listitem`/`row` by receipt) and opens the panel.
- [ ] **Step 4:** `tsc`, eslint on touched files, no hex (`grep -n "#[0-9a-fA-F]\{3,6\}\b"`).

### Task 9: Receive page total box

**Files:** Modify `app/internal/inventory/receive/_components/receive-form.tsx` (total box near line 259, submit label, success
toast). Uses `useApprovalLimit()`.

- [ ] **Step 1:** Under the total: the two exact copy lines (by `needsApproval(totalCents, limitCents)`); button text
  **Post to stock** / **Save for approval**; on success with `status === 'awaiting_approval'` toast
  "Saved. Waiting for approval because it is over ₱{limit}." and go back to `?tab=receiving`.
- [ ] **Step 2:** On-screen check with a stubbed limit of ₱20,000: totals ₱20,000.00 and ₱20,000.01 show the right line and label.

### Task 10: Count tab block message and transfer warning

**Files:** Modify `_components/physical-count-tab.tsx` (replace Start count with the block message when the 409 copy is known
up front from `useReceivings(branchId).data.awaiting`), `app/internal/inventory/transfer/_components/transfer-form.tsx` (warning).

- [ ] **Step 1:** Count tab: when `awaiting.length > 0`, show the exact block copy and no Start button; the server 409 still guards.
- [ ] **Step 2:** Send/Request page: amber warning with the exact copy when the *sending* branch has awaiting deliveries.

### Task 11: Full verification and hand-off

- [ ] `pnpm test` all pass; `tsc` clean; eslint clean on every touched path.
- [ ] `pnpm test:db tests/db/inventory-receiving.db.test.ts tests/db/inventory-physical-count.db.test.ts tests/db/inventory-transfer.db.test.ts`
  all pass.
- [ ] On-screen check (temporary stubbed page, deleted after; 404 confirmed) at 1440 / 834 / 390: cards, approve, reject with reason,
  limit dialog, filters, page bar, export download, panel tones, count block, transfer warning.
- [ ] Report to Hannah: what changed, checks and results, what was not run (e2e, real data, seed if not yet approved), then ask
  for one commit (excluding `next-env.d.ts`).
