# Suppliers master list (real database) — short design

Date: 2026-12-08 · App: freshmart-production · Size: small change

## Why
Admin side is moving to the database, master data first (Bea, Dec 8). Bea picked **Suppliers as
the first step**: stock receiving needs a supplier, and today there is no screen to enter one
(the `suppliers` table exists but nothing writes to it; the old demo only had fake records).

## Goals
- Admin can **list, search, add and edit** suppliers, saved in the database.
- Fields (Bea): **Code** (auto-generated, required), **Name** (required), Term, Account No.,
  TIN/VAT #, Contact, Tel No., Fax, Email, Address, Note, **Status** (Active / Inactive).
- Each supplier shows **date created, created by, date modified, modified by**.

## Non-goals
- Delete. Receivings will point to suppliers, so "remove" = status **Inactive**.
- Linking suppliers to products, purchase orders, receiving (later Stock step).
- Per-branch suppliers. Suppliers are **shop-wide**.
- Import/export.

## Approaches
1. **Branches pattern (picked by Bea):** table with search; Add/Edit in the shared `FormDialog`
   (widened, two columns); created/modified details at the bottom of the Edit dialog. Reuses
   `createCrudHooks`, `useFormDialog`, `FormDialog`, `PageHeader`, `DataTable`.
2. Separate full pages (`/suppliers/new`, `/suppliers/[id]`): more room, but more files and a
   different pattern from Branches.
3. Inline-editable table: ruled out; 11 fields is too many and there is no shared helper.

## Decided
- **Term** is free text (Bea).
- **Code** format `SUP-0001`, `SUP-0002`, … from a Postgres sequence (no duplicates when two
  admins save at once); not editable; unique. *(Claude's call, Bea did not object.)*
- **Contact** = contact person's name; **Tel No.** = phone. *(Claude's call.)*
- Route `/internal/suppliers`, sidebar **Catalog & Stock → Suppliers**. *(Claude's call.)*
- New permission module **`suppliers`** (create / read / update / delete). Admin and Super Admin
  get it through their "all" grants; **Branch Manager gets read** (to pick a supplier when
  receiving). *(Claude's call.)*

## Design
- **Database (migration, dev DB only, needs Bea's OK before running):**
  - `suppliers`: add `code` (unique, required), `account_no`, `tin`, `fax`, `address`, `note`,
    `status` (enum `supplier_status`: `active`/`inactive`, default `active`), `updated_at`,
    `created_by_id`, `updated_by_id` (→ `users`, nullable FK).
  - Rename nothing. Existing `contact_person`, `phone`, `email`, `terms` are reused;
    `lead_days` stays unused.
  - Sequence `supplier_code_seq`; the service builds `SUP-` + number padded to 4.
  - The table has 0 rows, so `code` can be added as NOT NULL safely.
- **Schema** `schema/supplier.ts`: name 1–120 required; optional trimmed strings (empty → null)
  for the rest; email validated when given; status `active`/`inactive`. Same schema for the form
  and the API.
- **Helper** `prisma/helper/supplier.ts` (queries only), **service** `services/suppliers.ts`
  (code generation, sets created/updated by from the session user).
- **API:** `GET/POST /api/admin/suppliers`, `PATCH /api/admin/suppliers/[id]`,
  `requirePermission("suppliers", "read" | "create" | "update")`, `withApi` error envelope.
- **Seed:** add the `suppliers` module and the Branch Manager read grant to `seed-data.ts`;
  re-run the seed on the dev DB (idempotent; adds 4 permissions and the grants).
- **UI** `app/internal/suppliers/`: `page.tsx` (server, permission check) →
  `_components/suppliers-manager.tsx`, `columns.tsx`, `supplier-form.tsx`; hook
  `hooks/use-suppliers.ts` = one `createCrudHooks` call. Table columns: code, name, contact,
  tel no., status. Theme tokens only, no hex colours.
- **Tests (TDD):** schema rules, code format/padding, service sets created/updated by, API
  permission (403 without `suppliers:create`), seed-data includes the module and grant.

## Left to the builder
- Exact column widths, dialog width, search fields (name + code at minimum).
