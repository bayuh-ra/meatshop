# Categories master list (real database) — design

Date: 2026-12-09 · App: freshmart-production · Size: project (migration + photo storage + tree UI)

## Why
Admin side is moving to the database, master data first (Bea, Dec 8). Suppliers is done.
Categories is next because every product will belong to one. Today the screen
`/internal/catalog/categories` is a demo that saves to the browser (localStorage); the
`categories` table exists in the database but nothing writes to it.

## Goals
- Admin can **list, add, edit, reorder and delete** categories and subcategories, saved in the
  database.
- Fields (Bea): **Name** (required), **Code** (auto), **Sort** (auto), **Colour**, **Description**
  (optional), **Cover photo**, **Show in customer app** (toggle), **Cold chain required**
  (toggle), **date created, created by, date modified, modified by**.
- **Subcategories** stay (Bea).
- Cover photos are stored in **Neon Object Storage** (Bea).

## Non-goals
- **"Sold by default" (kg / pack / piece).** Removed from categories (Bea): it belongs to the
  product. In the demo it only pre-filled the Add-product form.
- **Emoji icon.** Dropped (not in Bea's list).
- Moving the other demo screens (products, orders, packing, customer app) onto the real
  categories. They keep reading the demo store until their own step.
- Customer-app display of categories (later Customer step).
- Import / export. Image cropping or resizing.

## Approaches
1. **Suppliers pattern, tree view (picked):** one screen with a tree table (top-level rows,
   subcategories under them), Add/Edit in the shared `FormDialog`, reorder with up/down arrows,
   same layers as Suppliers (`schema/` → API → `services/` → `prisma/helper/` →
   `createCrudHooks`). Reuses everything already built.
2. Two separate lists (categories page + subcategories page): simpler tables, but the order on
   the customer app is hard to see, and it differs from the demo Bea already knows.
3. Drag-and-drop ordering: nicer to use, but needs a new library and more testing; arrows already
   match Bea's "sort number" model.

## Decided
- **Code (Bea):** plain number `0001`, `0002`, … no prefix. From a Postgres sequence
  (`category_code_seq`, function `next_category_code()` = `lpad(n, greatest(4, length(n)), '0')`,
  same as Suppliers without `SUP-`). Unique, never edited, never reused, never changes when the
  sort changes. Subcategories draw from the same series.
- **Sort (Bea, option B "close the gap"):** numbers run 1, 2, 3 … with no holes **within each
  group** (top-level categories are one group; each parent's subcategories are their own
  group). New → last + 1. Delete → the ones after it move up by 1. Up/down arrow → swaps with the
  neighbour. Sort is shown, not typed. *(Per-group numbering is Claude's call, Bea did not
  object.)*
- **Description (Bea):** optional, up to 500 characters.
- **Subcategories:** one level only (Pork → Belly). A category that has subcategories cannot be
  made a subcategory; a subcategory's parent must be top-level. *(Claude's call, Bea did not
  object.)*
- **Delete:** a real delete, **blocked** while the category has subcategories, products, or
  special-discount links (the database would otherwise silently remove those links, because
  `product_categories` cascades). Blocked → clear message ("Move or delete its 3 subcategories
  first"). Deleting also removes its photo from storage. *(Claude's call, Bea did not object.)*
- **Colour:** chosen from a fixed list (Red, Copper, Gold, Plum, Teal, Blue, Grey, the demo's
  list), stored as a key (`red`, `copper`, …). **Subcategories use their parent's colour** (no
  colour field on subcategories), as in the demo. *(Claude's call.)*
- **Show in customer app** reuses the existing `is_active` column (default on). Hiding a parent
  will hide its subcategories in the customer app; this is a read rule for the Customer step,
  and the subcategories' own toggles are **not** changed when the parent is hidden. *(Claude's
  call.)*
- **Cold chain required:** own toggle on every category and subcategory, default off.
- **Photos (Bea, option A):** a new **public** bucket `catalog-images` (anyone can view by link,
  for the customer app). Category and later product photos go there. The existing private
  `uploads` bucket is kept for private files.
- **Permissions:** the `categories` module already exists in the seed (create/read/update/delete);
  Admin and Super Admin get it through "all". No new grants. *(Claude's call.)*
- **Route:** keep `/internal/catalog/categories` (replace the demo page in place).

## Design

### Database (migration — needs Bea's OK before running)
Neon project `cool-leaf-45185891` has **one branch, `production`**, and the app uses it. Before
running, ask Bea whether to create a `dev` branch first (`neon branches create`) and point
`.env.local` at it. The plan **prepares** the migration and the `neon.ts` change; running them is a
separate gated step that stops for Bea's OK. `categories` has **0 rows** (checked 2026-12-09); the
migration starts with a guard that aborts if any rows exist, so no backfill is needed.
- `categories`: add
  - `code` text NOT NULL DEFAULT `next_category_code()`, unique index;
  - `description` text NULL;
  - `color` enum `category_color` (`red`,`copper`,`gold`,`plum`,`teal`,`blue`,`grey`) NULL
    (NULL for subcategories);
  - `cold_chain_required` boolean NOT NULL DEFAULT false;
  - `created_by_id`, `updated_by_id` uuid NULL → `users`, `ON DELETE SET NULL`;
  - `is_active` gets DEFAULT true.
- Keep `slug` (unique, required): the service builds it **once, at creation**, from the
  category's own name (`Belly` → `belly`), adding `-2`, `-3` on a clash. It does **not** change on
  rename or parent change, so customer-app links stay stable. Not shown in the UI. *(Claude's
  call.)*
- **Duplicate names:** blocked among siblings (same parent, or both top-level), case-insensitive,
  409 "A category named Belly already exists here". The same name under different parents is
  fine. *(Claude's call.)*
- `sort_order` gets no default; the service always sets it.
- Keep `image_key` for the photo's object key.
- No unique index on (`parent_id`, `sort_order`): swaps would trip it mid-update. The service
  keeps the numbering inside a transaction instead.
- Hand-written SQL in `prisma/migrations/<ts>_categories_master/migration.sql` with a rollback
  comment at the top; `prisma/schema.prisma` updated to match (drift check must exit 0).

### Photo storage
- `neon.ts`: add `"catalog-images": { access: "public_read" }`, then `neon deploy` (**needs
  Bea's OK**; it also re-pulls `AWS_*` variables into `.env.local`).
- Packages: `files-sdk`, `@aws-sdk/client-s3`, `@aws-sdk/s3-presigned-post`,
  `@aws-sdk/s3-request-presigner` (the Neon adapter reads `AWS_ACCESS_KEY_ID`,
  `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`, `AWS_REGION` from the environment).
- **Upload goes through our API** (`POST /api/admin/categories/photo`, multipart). The server
  checks the type and size, then uploads with `files-sdk`. *(Claude's call: no browser→bucket
  CORS setup needed and the size check is enforced on the server; photos are small.)*
  - Allowed: JPEG, PNG, WebP; max **4 MB** (stays under common serverless body limits).
  - Key: `categories/<uuid>.<ext>`, a **new key on every upload** (no cache problems).
  - Returns `{ key, url }`. The key is saved on the category when the form is saved; the old
    photo is deleted after a successful save. An uploaded photo whose form is cancelled is left
    behind (accepted; a cleanup job can come later).
- Public URL = `${AWS_ENDPOINT_URL_S3}/catalog-images/<key>` (path-style, per Neon's docs for
  `public_read` buckets), built on the server in one helper (`lib/storage.ts`). No credentials
  ever reach the browser. After `neon deploy`, a smoke check uploads a test file and opens its
  URL without credentials; if the format differs, only `lib/storage.ts` changes. Thumbnails use a
  plain `<img>` (no `next/image` config needed). *(Claude's call.)*
- **Subcategories can have a cover photo too** (optional for every category). Changing the
  parent doesn't touch the photo. *(Claude's call.)*
- **Hosting:** the `AWS_*` variables must also be added to wherever the app is deployed before
  that deploy; this build only uses `.env.local`.

### Layers (same as Suppliers)
- `types/category.ts`: `CategoryColor`, `CategoryRow` (incl. `photoUrl`, `parentName`,
  `childCount`, created/updated by names).
- `schema/category.ts`: name 1–60 required; description optional ≤ 500; `parentId` optional uuid;
  `color` one of the 7 keys, required for top-level and must be absent for subcategories;
  `imageKey` optional; `showInApp` boolean; `coldChainRequired` boolean. Share
  `optionalText`/`clearable` by moving them from `schema/supplier.ts` and `schema/branch.ts` into
  one shared file (the Suppliers review asked for this when Categories needs them).
- `prisma/helper/category.ts` (queries only), `services/categories.ts` (code/slug, sort rules,
  delete checks, parent rules, created/updated by, transactions).
- **API:**
  - `GET /api/admin/categories` (`categories:read`) — the whole tree, sorted.
  - `POST /api/admin/categories` (`create`) → `{ id, code }`.
  - `PATCH /api/admin/categories/[id]` (`update`) — fields; changing the parent moves it to the
    end of the new group and closes the gap in the old one.
  - `POST /api/admin/categories/[id]/move` (`update`) body `{ direction: "up" | "down" }`.
  - `DELETE /api/admin/categories/[id]` (`delete`) — 409 with the reason when blocked.
  - `POST /api/admin/categories/photo` (`update` or `create`) — upload.
  - All use `withApi`, `requirePermission`, Zod parse.
- `hooks/use-categories.ts` with `createCrudHooks` plus move/delete/upload mutations;
  `constants/query-keys.ts` gets `categories`.

### Screen `app/internal/catalog/categories/`
- `page.tsx` (server, permission check) → `_components/categories-manager.tsx`, tree table,
  `category-form.tsx`.
- Tree table: one row per top-level category, its subcategories indented under it (expand /
  collapse). Columns: sort, code, photo thumbnail, name, colour dot, show in app, cold chain,
  subcategory count. Row actions: Edit, Add subcategory (top-level only), Up, Down (disabled at
  the ends), Delete (confirm dialog).
- Form (`FormDialog`, wide): Parent (none = top-level), Name, Colour (top-level only),
  Description, Cover photo (upload / replace / remove, preview), Show in customer app, Cold chain
  required. Edit shows created/modified date and by at the bottom, as in Suppliers.
- Colours appear through theme tokens: add `--category-red` … `--category-grey` CSS variables in
  the global stylesheet (light and dark) and use them through classes. No hex in components.
- Drops the demo's separate "Customer app order" strip: the top-level sort is that order.

### Tests (TDD)
- Schema: name required, description limit, colour required for top-level / forbidden for sub.
- Code format `0001`, `0010`, `10000`.
- Sort: create appends; delete closes the gap; up/down swaps; first can't go up, last can't go
  down; parent change appends to the new group and closes the old gap.
- Rules: a sub can't get subcategories; delete blocked with subcategories / products /
  discount links; slug clash gets `-2`; slug unchanged on rename; duplicate sibling name → 409
  (case-insensitive), same name under another parent allowed.
- Service sets created/updated by. API returns 403 without the permission, 409 on blocked delete.
- Photo route: rejects wrong type and > 4 MB; storage calls are mocked in unit tests.

## Review focus
- Two admins reordering at the same time must not end with duplicate or missing numbers (lock
  the group's rows in the transaction).
- Deleting a category whose photo delete fails must still delete the row (log the storage
  error).
- Very long names in the tree; a category with 0 subcategories expanded.

## Left to the builder
- Column widths, dialog width, expand-all default, exact confirm wording, and the exact CSS
  colour values for the tokens (close to the demo's colours).

## Changes after the browser review (Bea, 2026-12-09)

These replace the matching parts above.

- **Layout:** back to the demo's design, rebuilt with theme tokens: a "Customer app order" card
  (colour circles, left to right), then the category tree card on the left and an editor panel on
  the right (under the tree on phones/tablets). No add/edit dialog; Delete sits in the editor.
- **Colour:** any colour, picked with a colour square + hue slider, eyedropper (Chrome/Edge),
  a HEX box, the 7 old colours as swatches, and the colours other categories already use.
  Stored as lowercase `#rrggbb` in `categories.color VARCHAR(7)` with check constraint
  `categories_color_hex`; migration `20261209130000_category_color_hex` turned the old names into
  their hex and dropped the `category_color` enum. No opacity. Library: `react-colorful`.
- The `--category-*` CSS variables are gone; category colours are data, not theme colours.
