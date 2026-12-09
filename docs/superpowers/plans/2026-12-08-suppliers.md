# Suppliers Master List Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admins can list, search, add and edit suppliers saved in the database, with auto codes and created/modified tracking.

**Architecture:** Same layers as Branches: Zod schema (`schema/`) → API route (`withApi` + `requirePermission`) → service (`services/`, rules + who did it) → Prisma helper (`prisma/helper/`, queries only) → TanStack hooks (`createCrudHooks`) → screen (`PageHeader` + `DataTable` + `FormDialog`). The supplier code comes from a Postgres sequence via a column default, so two saves at once never share a code.

**Tech Stack:** Next.js 16 App Router, Prisma 7 + Neon Postgres, Zod 4, react-hook-form, TanStack Query/Table, Vitest, pnpm.

**Spec:** `docs/superpowers/specs/2026-12-08-suppliers-design.md`

## Global Constraints

- Fields: Code (auto, required), Name (required), Term (free text), Account No., TIN/VAT #, Contact (person's name), Tel No., Fax, Email, Address, Note, Status (`active` / `inactive`, default `active`).
- Show date created, created by, date modified, modified by.
- Code format `SUP-0001`, unique, not editable, never reused.
- No delete. Shop-wide (no branch). Route `/internal/suppliers`, sidebar **Catalog & Stock → Suppliers**.
- Permission module key `suppliers` (name "Suppliers"); Branch Manager gets `suppliers: ["read"]`.
- No hex colours in new components (theme tokens only). Shared helpers first (`createCrudHooks`, `useFormDialog`, `FormDialog`, `PageHeader`, `DataTable`, form fields).
- Database work on the **dev** DB only, and only after Bea approves the migration (state target, impact, rollback).
- **No commits or pushes** without Bea's separate approval. Tasks end with "stage only"; one commit at the end after approval.
- Run tests with `pnpm exec vitest run`, types with `pnpm exec tsc --noEmit`, lint with `pnpm lint` (the old `contexts/store.tsx:137` error is pre-existing).

## Review Focus

- **Code past 9999:** the 10,000th supplier must be `SUP-10000`, not truncated to `SUP-1000`. Pinned by `next_supplier_code()` using `greatest(4, length(n))` padding, and checked in Task 1 Step 6.
- **Clearing a field in Edit:** emptying Fax (or any optional field) and saving must store `null`, not keep the old value. Task 2 test `update turns "" into null`.
- **Blank name:** a name of only spaces is rejected with "Required". Task 2 test.
- **View-only user:** a Branch Manager sees the list but no Add/Edit, and `POST /api/admin/suppliers` answers 403. Task 4 route test + Task 5 browser check.
- **Who changed it:** editing sets modified-by to the editor and leaves created-by alone. Task 3 test `update sets updatedById only`.

---

### Task 1: Database, permission seed and types

**Files:**
- Modify: `prisma/schema.prisma` (model `Supplier`, model `User` back-relations, new enum `SupplierStatus`)
- Create: `prisma/migrations/20261208130000_suppliers_master/migration.sql`
- Modify: `prisma/seed-data.ts` (MODULES, Branch Manager grants)
- Modify: `tests/unit/seed-data.test.ts`
- Create: `types/supplier.ts`

**Interfaces:**
- Produces: Prisma `Supplier` fields `code, name, terms, accountNo, tin, contactPerson, phone, fax, email, address, note, status, createdAt, updatedAt, createdById, updatedById`, relations `createdBy`, `updatedBy` (User, names `"Supplier_createdBy"`, `"Supplier_updatedBy"`).
- Produces: `types/supplier.ts`:
  ```ts
  export type SupplierStatus = 'active' | 'inactive';
  export type SupplierRow = {
    id: string; code: string; name: string; terms: string | null; accountNo: string | null; tin: string | null;
    contactPerson: string | null; phone: string | null; fax: string | null; email: string | null;
    address: string | null; note: string | null; status: SupplierStatus;
    createdAt: string; updatedAt: string; createdByName: string | null; updatedByName: string | null;
  };
  ```

- [ ] **Step 1: Update the seed-data tests first**
  In `tests/unit/seed-data.test.ts`: module count 76 → **80** for Super Admin, 72 → **76** for Admin, and add:
  ```ts
  it("seeds the suppliers module", () => {
    expect(MODULES.find((m) => m.key === "suppliers")?.name).toBe("Suppliers");
  });
  it("lets Branch Manager read suppliers only", () => {
    expect((role("Branch Manager").grants as Record<string, string[]>).suppliers).toEqual(["read"]);
  });
  ```
  Also update any test that counts modules (19 → 20).

- [ ] **Step 2: Run and see them fail**
  Run: `pnpm exec vitest run tests/unit/seed-data.test.ts` — Expected: FAIL (no suppliers module, 76 ≠ 80).

- [ ] **Step 3: Add the module and grant**
  `prisma/seed-data.ts`: add `{ key: "suppliers", name: "Suppliers" }` right after `inventory`; add `suppliers: ["read"]` to Branch Manager's grants.

- [ ] **Step 4: Run the seed-data tests** — Expected: PASS.

- [ ] **Step 5: Change the Prisma model**
  `Supplier`: add `code String @unique @default(dbgenerated("next_supplier_code()"))`, `accountNo String? @map("account_no")`, `tin String?`, `fax String?`, `address String?`, `note String?`, `status SupplierStatus @default(active)`, `updatedAt DateTime @default(now()) @updatedAt @map("updated_at") @db.Timestamptz`, `createdById String? @map("created_by_id") @db.Uuid`, `updatedById String? @map("updated_by_id") @db.Uuid`, the two User relations with `onDelete: SetNull`, and `@@index([name])`. Enum `SupplierStatus { active inactive @@map("supplier_status") }`. Add `suppliersCreated Supplier[] @relation("Supplier_createdBy")` and `suppliersUpdated Supplier[] @relation("Supplier_updatedBy")` to `User`.
  *(Deviation from the spec, same result: the database builds the code, not the service, so it is atomic and needs no extra query.)*

- [ ] **Step 6: Write the migration SQL**
  Generate the diff: `pnpm exec prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script`. Save it as `prisma/migrations/20261208130000_suppliers_master/migration.sql` with these lines **first**: `CREATE SEQUENCE IF NOT EXISTS "supplier_code_seq";` and the function
  ```sql
  CREATE OR REPLACE FUNCTION next_supplier_code() RETURNS text LANGUAGE plpgsql AS $$
  DECLARE n bigint := nextval('supplier_code_seq');
  BEGIN RETURN 'SUP-' || lpad(n::text, greatest(4, length(n::text)), '0'); END $$;
  ```
  Check by reading: no DROP statements; the function and sequence come before the `ALTER TABLE`; `code` added as NOT NULL with the default (table has 0 rows); FKs `ON DELETE SET NULL`. Add a top comment with rollback: drop the new columns and FKs, then the enum, the function and the sequence.

- [ ] **Step 7: Stop and ask Bea to approve running it**
  Message: target = dev Neon `neondb`; impact = adds columns to the empty `suppliers` table, a sequence and an enum, nothing deleted; rollback = the comment in the file. Wait for yes.

- [ ] **Step 8: Apply, generate, seed**
  Run: `pnpm exec prisma migrate deploy`, then `pnpm exec prisma generate`, then `pnpm exec prisma db seed`.
  Expected: migration applied; seed summary shows 20 modules and 80 permissions; `pnpm exec prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` exits 0.
  Then check the padding once with a read-only query (temporary script, deleted after): `SELECT 'SUP-' || lpad('12345', greatest(4, length('12345')), '0')` returns `SUP-12345` (same expression as the function, without using up a code).

- [ ] **Step 9: Create `types/supplier.ts`** (as in Interfaces). Run `pnpm exec tsc --noEmit` — Expected: no errors.

- [ ] **Step 10: Stage only** (`git add` the files above).

---

### Task 2: Zod schema

**Files:**
- Create: `schema/supplier.ts`
- Test: `tests/unit/supplier-schema.test.ts`

**Interfaces:**
- Produces: `supplierStatusSchema` (`z.enum(['active','inactive'])`), `supplierSchema` (create), `updateSupplierSchema` (partial, "Nothing to update" refine), types `SupplierInput`, `UpdateSupplierInput`.
- Field keys (both schemas): `name, terms, accountNo, tin, contactPerson, phone, fax, email, address, note, status`. No `code`.
- Max lengths: name 120, terms 100, accountNo 50, tin 30, contactPerson 120, phone 30, fax 30, email 254, address 300, note 1000.

- [ ] **Step 1: Write the failing tests**
  ```ts
  it('requires a name', () => expect(supplierSchema.safeParse({ name: '   ' }).success).toBe(false));
  it('defaults status to active', () => expect(supplierSchema.parse({ name: 'Bansalan Hog Farm' }).status).toBe('active'));
  it('drops empty optional fields on create', () => expect(supplierSchema.parse({ name: 'A', fax: '' }).fax).toBeUndefined());
  it('rejects a bad email', () => expect(supplierSchema.safeParse({ name: 'A', email: 'nope' }).success).toBe(false));
  it('ignores a code sent by the client', () => expect('code' in supplierSchema.parse({ name: 'A', code: 'SUP-9' })).toBe(false));
  it('update turns "" into null', () => expect(updateSupplierSchema.parse({ fax: '' }).fax).toBeNull());
  it('update rejects an empty body', () => expect(updateSupplierSchema.safeParse({}).success).toBe(false));
  it('rejects a name over 120 characters', () => expect(supplierSchema.safeParse({ name: 'x'.repeat(121) }).success).toBe(false));
  ```

- [ ] **Step 2: Run** `pnpm exec vitest run tests/unit/supplier-schema.test.ts` — Expected: FAIL (module not found).

- [ ] **Step 3: Implement `schema/supplier.ts`** following `schema/branch.ts` (`optionalText` for create, `clearable` for update, email piped through `z.string().email('Enter a valid email')`). Zod objects strip unknown keys, which covers the `code` test.

- [ ] **Step 4: Run the test** — Expected: PASS.

- [ ] **Step 5: Stage only.**

---

### Task 3: Prisma helper and service

**Files:**
- Create: `prisma/helper/supplier.ts`
- Create: `services/suppliers.ts`
- Test: `tests/unit/suppliers.test.ts`

**Interfaces:**
- Consumes: `SupplierInput`, `UpdateSupplierInput` (Task 2); `SupplierRow` (Task 1); `SessionUser` from `lib/auth/session`; `notFound` from `services/access/shared`.
- Produces (helper): `findSuppliers()`, `findSupplierById(id: string)`, `insertSupplier(data: Prisma.SupplierUncheckedCreateInput)`, `updateSupplierRow(id: string, data: Prisma.SupplierUncheckedUpdateInput)`. List select includes `createdBy: { select: { name: true } }`, `updatedBy: { select: { name: true } }`; order by `code` asc.
- Produces (service): `listSuppliers(): Promise<SupplierRow[]>`, `createSupplier(actor: SessionUser, input: SupplierInput): Promise<{ id: string; code: string }>`, `updateSupplier(actor: SessionUser, id: string, input: UpdateSupplierInput): Promise<{ id: string }>`.

- [ ] **Step 1: Write the failing tests** (mock `../../lib/db` like `tests/unit/branches.test.ts`)
  - `create sets createdById and updatedById to the actor` — `prisma.supplier.create` called with `data` containing `{ name: 'A', createdById: 'actor', updatedById: 'actor', fax: null }` and never a `code` key.
  - `create returns the database code` — create resolves `{ id: 'x', code: 'SUP-0001' }` → service returns the same.
  - `update sets updatedById only` — `prisma.supplier.update` `data` has `updatedById: 'actor'` and no `createdById`.
  - `update of a missing supplier is 404` — `findUnique` resolves null → HttpError 404.
  - `list maps rows to SupplierRow` — a row with `createdAt: new Date('2026-12-08T01:00:00Z')`, `createdBy: { name: 'Hannah' }`, `updatedBy: null` maps to `createdAt: '2026-12-08T01:00:00.000Z'`, `createdByName: 'Hannah'`, `updatedByName: null`.

- [ ] **Step 2: Run** `pnpm exec vitest run tests/unit/suppliers.test.ts` — Expected: FAIL.

- [ ] **Step 3: Implement the helper and service.** The service converts `undefined` optional fields to `null` on create; on update it copies only defined keys (same loop as `services/branches.ts`) and adds `updatedById`. No permission or rank check in the service (the route's `requirePermission` is the gate; suppliers are not scope-limited).

- [ ] **Step 4: Run the test** — Expected: PASS.

- [ ] **Step 5: Stage only.**

---

### Task 4: API routes

**Files:**
- Create: `app/api/admin/suppliers/route.ts` (GET, POST)
- Create: `app/api/admin/suppliers/[id]/route.ts` (PATCH)
- Test: `tests/unit/suppliers-route.test.ts`

**Interfaces:**
- Consumes: service functions (Task 3), schemas (Task 2), `requirePermission`, `withApi`, `idSchema` from `schema/access`.
- Produces: `GET /api/admin/suppliers` → `{ suppliers: SupplierRow[] }`; `POST` → 201 `{ id, code }`; `PATCH /api/admin/suppliers/[id]` → 200 `{ id }`.

- [ ] **Step 1: Write the failing tests** (mock `lib/rbac/can` and `services/suppliers` like `tests/unit/admin-user-route.test.ts`)
  - `POST without suppliers:create answers 403` — `requirePermission` rejects with `new HttpError(403, 'FORBIDDEN', 'Not allowed')` → status 403, `createSupplier` not called.
  - `POST checks suppliers:create` — `requirePermission` called with `('suppliers', 'create')`; status 201.
  - `POST with a blank name answers 400 with a name field error`.
  - `PATCH with a non-UUID id answers 400`.
  - `GET checks suppliers:read`.

- [ ] **Step 2: Run** `pnpm exec vitest run tests/unit/suppliers-route.test.ts` — Expected: FAIL.

- [ ] **Step 3: Implement both route files** as copies of the branches routes with the supplier names.

- [ ] **Step 4: Run the test** — Expected: PASS.

- [ ] **Step 5: Stage only.**

---

### Task 5: Screen, sidebar and docs

**Files:**
- Modify: `constants/query-keys.ts` (add `suppliers: ['admin', 'suppliers'] as const`)
- Create: `hooks/use-suppliers.ts`
- Create: `app/internal/suppliers/page.tsx`
- Create: `app/internal/suppliers/_components/suppliers-manager.tsx`, `columns.tsx`, `supplier-form.tsx`
- Modify: `app/internal/_components/sidebar.tsx` (Catalog & Stock items)
- Modify: `README.md`, `PROJECT-ARCHITECTURE.md` (migration status / module list)

**Interfaces:**
- Consumes: API (Task 4), `SupplierRow` (Task 1), `supplierSchema` (Task 2).
- Produces: `useSuppliers`, `useCreateSupplier`, `useUpdateSupplier` from one `createCrudHooks<SupplierRow, z.input<typeof supplierSchema>>({ queryKey: queryKeys.suppliers, url: '/api/admin/suppliers', listField: 'suppliers' })`; `supplierColumns(onEdit?)`.

- [ ] **Step 1: Hook and query key** as above.

- [ ] **Step 2: Page** `app/internal/suppliers/page.tsx`: copy `app/internal/admin/branches/page.tsx` — `requireInternal`, redirect to `/unauthorized` without `suppliers:read`, load `listSuppliers()` plus `can(...)` for create/update, `<DashboardLayout title="Suppliers" eyebrow="Catalog & Stock" hideBranch>`.

- [ ] **Step 3: Manager + columns** like `branches-manager.tsx`: eyebrow `"{n} suppliers"`, title "Suppliers", description "Suppliers deliver your stock. To stop using one, set it to Inactive (suppliers are never deleted, because deliveries refer to them).", button "Add supplier", empty text "No suppliers yet. Add your first supplier.", search placeholder "Search suppliers". Columns: Code, Name, Contact, Tel No., Status (Active / Inactive badge), edit action when allowed. Search matches code and name.

- [ ] **Step 4: Form** `supplier-form.tsx` like `branch-form.tsx`: `FormDialog` title "Add supplier" / "Edit supplier", two-column grid on `sm:` and up. Labels exactly: Name, Term, Account No., TIN/VAT #, Contact, Tel No., Fax, Email, Address (textarea), Note (textarea), Status (select: Active, Inactive). In Edit, show read-only above the fields: "Code SUP-0001", and below them "Created {date} by {name or —}" and "Modified {date} by {name or —}" (format `Dec 8, 2026, 3:05 PM`, `en-PH`). Server field errors through `applyApiError`. After create, toast "Supplier SUP-0001 added".

- [ ] **Step 5: Sidebar** — add `{ label: 'Suppliers', href: '/internal/suppliers', icon: I(Factory), perm: 'inventory.view' }` under Catalog & Stock (the sidebar still uses demo perm strings; the page itself checks the real `suppliers:read`).

- [ ] **Step 6: Checks**
  Run: `pnpm exec tsc --noEmit`, `pnpm exec vitest run`, `pnpm lint` — Expected: no type errors, all tests pass, lint only the pre-existing error.

- [ ] **Step 7: Browser check** (dev server via preview, one page at a time)
  1. `/internal/suppliers` shows the empty state.
  2. Add "Bansalan Hog Farm" with Term "30 days" → row shows `SUP-0001`, Active.
  3. Add a second → `SUP-0002`.
  4. Edit the first: clear nothing, set Fax, save; reopen → "Modified … by Super Admin"; then empty Fax and save → Fax gone after reload.
  5. Blank name → "Required" under Name, nothing saved.
  6. `fetch('/api/admin/suppliers')` returns both rows.
  Screenshot the list for Bea.

- [ ] **Step 8: Docs** — README "Apps"/status and PROJECT-ARCHITECTURE migration table: Suppliers = real database. Stage only.

- [ ] **Step 9: Ask Bea to commit** (one commit for the whole feature, `next-env.d.ts` excluded). Push only after a separate yes.
