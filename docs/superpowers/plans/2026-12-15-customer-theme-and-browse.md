# Customer Theme and Real Browsing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The whole site uses the client's palette from theme variables, and shoppers browse real products (home, categories, category, product, search) for one branch at a time on a mobile-first layout.

**Architecture:** Task 1 moves every legacy hex colour in `app/`, `components/`, `constants/` onto theme variables in `app/globals.css`. Task 2 adds a read-only shop catalog (`prisma/helper/shop.ts` → `services/shop.ts`) with one "sellable here" rule. Task 3 adds the branch cookie API. Task 4 moves the five browse routes into a new route group `app/(browse)/` with its own server layout (header, search, branch chip, bottom bar), leaving cart/checkout/orders/account in `app/(shop)/` on the demo shell.

**Tech Stack:** Next.js 16 App Router (server components), Prisma 7, Zod 4, Tailwind 4, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-15-customer-theme-and-browse-design.md`

## Global Constraints

- Palette: red **#e10600**, near-black **#1a1a1a**, light grey **#f5f5f5**; white text on red. Whole site (customer side and back office).
- No "MEATSUKI"/"KarneKo" names, logos or artwork. Jovanne's logo and name stay.
- "Sellable here" = product `is_active`, has a category, that category is shown in app (`categories.is_active`) and, if a subcategory, its parent is shown too; branch row exists with `is_available = true` and `price_cents > 0`; branch `status = active`.
- Offered branches: `status = active` and (`delivery_enabled` or `pickup_enabled`). Default = first offered branch by `code`.
- Cookie `shop_branch`, 1 year, `SameSite=Lax`, `httpOnly`, path `/`.
- Prices are read-only (from iBS). Ordering button text: **"Online ordering opens soon"** (disabled).
- Coming-soon tiles: **Promos**, **Reorder**, **Track Order**, each labelled "Coming soon".
- Wording: "Login" / "log in", "Sign up"; never "sign in" / "register".
- No server actions; client writes go through `app/api/shop/*`. Zod parses every input.
- Light theme only. No in-browser splash.
- Stage only: no commits without Bea's approval. Never run anything on production. No migration.

## Review Focus

1. A `shop_branch` cookie with garbage (not a uuid) or a paused/closed/deleted branch id → default branch, never a 500.
2. Switching branch while on a product or category that the new branch doesn't sell → that page shows the not-found screen inside the browse layout, not a crash or a stale price.
3. An offered branch with zero sellable products → home shows "No products online at {branch} yet", not an empty grid.
4. Long names (60-character category, long product name) → tiles and cards clamp to 2 lines without breaking the grid on a 375 px screen.
5. Back office after the palette swap → primary buttons, active sidebar item and badges stay readable (white on #e10600; red text on white).

---

### Task 1: Theme variables and palette swap

**Files:**
- Modify: `app/globals.css`, `constants/shop.ts` (`themeColor`), the 113 files under `app/`, `components/`, `constants/` that contain legacy hex values
- Test: `tests/unit/theme-colors.test.ts`

**Interfaces:**
- Produces: Tailwind classes `bg-primary`, `text-primary`, `bg-primary-hover`, `bg-primary-soft`, `text-brand-ink`, `bg-brand-ink`, `bg-background`; CSS vars `--primary`, `--primary-hover`, `--primary-soft`, `--brand-ink`, `--background`.

- [ ] **Step 1: Write the failing test** `tests/unit/theme-colors.test.ts`

```ts
const LEGACY = /#(c8151d|ec1b26|2a2322|372e2f|ae754d|faf6f2|faf7f5|a3111a)\b/i;
// Category colour palettes are user data, not theme.
const ALLOW = ['app/internal/catalog/categories/_components/category-colors.ts'];
it('no legacy brand hex left in app, components, constants', () => {
  const hits = walk(['app', 'components', 'constants'], /\.(tsx?|css)$/)
    .filter((f) => !ALLOW.includes(f) && LEGACY.test(readFileSync(f, 'utf8')));
  expect(hits).toEqual([]);
});
it('globals.css defines the client palette', () => {
  const css = readFileSync('app/globals.css', 'utf8');
  expect(css).toMatch(/--primary:\s*#e10600/);
  expect(css).toMatch(/--brand-ink:\s*#1a1a1a/);
  expect(css).toMatch(/--background:\s*#f5f5f5/);
});
```
(`walk` = small recursive `readdirSync` helper inside the test file; paths with forward slashes.)

- [ ] **Step 2: Run** `pnpm vitest run tests/unit/theme-colors.test.ts` — Expected: FAIL, ~113 files listed.

- [ ] **Step 3: Update `app/globals.css`**: `--primary: #e10600`, `--ring: #e10600`, `--primary-hover: #b80500`, `--primary-soft: #fde8e7`, `--brand-ink: #1a1a1a`, `--brand-accent: var(--primary)`, `--background: #f5f5f5`; set the legacy `--color-royal-blue*`, `--color-brand-red`, `--color-brand-charcoal(-soft)`, `--color-brand-copper`, `--color-brand-cream` to `var(--primary)` / `var(--primary-hover)` / `var(--brand-ink)` / `var(--background)` so any remaining name still themes; expose `--color-primary-hover`, `--color-primary-soft` in `@theme inline`. Update the header comment's palette list. `constants/shop.ts` `themeColor: '#e10600'` is allowed (not legacy).

- [ ] **Step 4: Replace legacy hex in the 113 files.** Mapping: `#c8151d`/`#ec1b26`/`#ae754d` → `primary`; `#a3111a` → `primary-hover`; `#2a2322`/`#372e2f` → `brand-ink`; `#faf6f2`/`#faf7f5` → `background`. In class strings use the token class (`bg-[#c8151d]` → `bg-primary`, `hover:bg-[#a3111a]` → `hover:bg-primary-hover`, `text-[#2a2322]/70` → `text-brand-ink/70`); in TS values (chart colours, inline styles) use `'var(--primary)'` etc. Mechanical script is fine; review its diff.

- [ ] **Step 5: Run** the theme test → PASS; `pnpm test` → all pass; `npx tsc --noEmit` → no errors.

- [ ] **Step 6: Look at it.** On the 3101 server, screenshot `/internal/catalog/products` (desktop) and `/login` (mobile) to `test-results/theme-*.png`; check Review Focus 5 by eye.

- [ ] **Step 7: Stage** the changed files.

---

### Task 2: Shop catalog service (read-only)

**Files:**
- Create: `prisma/helper/shop.ts`, `services/shop.ts`, `schema/shop.ts`
- Test: `tests/db/shop.db.test.ts`, `tests/unit/shop-schema.test.ts`

**Interfaces:**
- Produces (in `services/shop.ts`):
  - `type ShopBranch = { id: string; code: string; name: string }`
  - `type ShopCategory = { id: string; slug: string; name: string; color: string | null; imageUrl: string | null }`
  - `type ShopProductCard = { id: string; name: string; priceCents: number; unit: 'kg'|'pack'|'piece'|'tray'; imageUrl: string | null; categoryColor: string | null }`
  - `type ShopProductDetail = ShopProductCard & { description: string | null; size: string | null; soldByWeight: boolean; weightChoicesG: number[]; specialDiscountEligible: boolean; images: { url: string; alt: string | null }[]; cutOptions: { id: string; name: string; feeCents: number; feeType: string }[]; category: ShopCategory }`
  - `listOfferedBranches(): Promise<ShopBranch[]>`
  - `resolveShopBranch(cookieValue: string | undefined): Promise<ShopBranch | null>` — null only when no offered branch exists
  - `listHomeCategories(branchId): Promise<ShopCategory[]>` — top-level, shown, with ≥1 sellable product (own or a shown subcategory's), by `sort_order`
  - `listPopular(branchId, limit = 8): Promise<ShopProductCard[]>` — `last_imported_at` desc, then name
  - `getCategoryPage(branchId, slug): Promise<{ category: ShopCategory; subcategories: ShopCategory[]; products: (ShopProductCard & { categoryId: string })[] } | null>` — products of the category and its shown subcategories, by name; null if hidden/missing/top-level-parent hidden
  - `getShopProduct(branchId, id): Promise<ShopProductDetail | null>`
  - `searchProducts(branchId, q): Promise<ShopProductCard[]>` — name or sku contains `q` (insensitive), max 50, `[]` for blank
- In `schema/shop.ts`: `shopSearchSchema = z.object({ q: z.string().trim().max(80).default('') })`, `shopBranchSchema = z.object({ branchId: z.uuid() })`, `UNIT_LABEL = { kg: 'kg', piece: 'pc', pack: 'pack', tray: 'tray' }`.

- [ ] **Step 1: Write failing DB tests** `tests/db/shop.db.test.ts` (test branch only; fixture names tagged `Shop ${STAMP}` (STAMP = digits only, so no `_` sneaks into names), cleaned in `afterAll`). Fixture: branches A (active, delivery), B (active, pickup), P (paused); top category `Top` shown with subcategory `Sub` shown; hidden top `Hid` with shown subcategory `HidSub`; products: `pA` in Top online at A only, `pSub` in Sub online at A and B, `pHid` in HidSub online at A, `pZero` in Top price 0 at A, `pOff` in Top inactive product at A, `pPct` named `100% Pure_Lard ${STAMP}` in Top at A.

```ts
it('cookie garbage or paused branch → default offered branch', async () => {
  expect((await resolveShopBranch('nope'))?.id).toBe(defaultId);
  expect((await resolveShopBranch(P.id))?.id).toBe(defaultId);
  expect((await resolveShopBranch(B.id))?.id).toBe(B.id);
});
it('lists only sellable products at the branch', async () => {
  const ids = (await getCategoryPage(A.id, Top.slug))!.products.map((p) => p.id);
  expect(ids).toEqual(expect.arrayContaining([pA, pSub, pPct]));
  expect(ids).not.toEqual(expect.arrayContaining([pZero]));
  expect(ids).not.toContain(pOff);
  expect((await getCategoryPage(B.id, Top.slug))!.products.map((p) => p.id)).toEqual([pSub]);
});
it('hidden parent hides its subcategory and products', async () => {
  expect(await getCategoryPage(A.id, Hid.slug)).toBeNull();
  expect(await getCategoryPage(A.id, HidSub.slug)).toBeNull();
  expect(await getShopProduct(A.id, pHid)).toBeNull();
  expect((await listHomeCategories(A.id)).map((c) => c.id)).not.toContain(Hid.id);
});
it('product not sold at the branch → null', async () => {
  expect(await getShopProduct(B.id, pA)).toBeNull();
  expect((await getShopProduct(A.id, pA))?.priceCents).toBeGreaterThan(0);
});
it('search treats % and _ as text', async () => {
  expect((await searchProducts(A.id, '100%')).map((p) => p.id)).toEqual([pPct]);
  expect((await searchProducts(A.id, '_')).map((p) => p.id)).toEqual([pPct]);
  expect(await searchProducts(A.id, '   ')).toEqual([]);
});
```

Unit `tests/unit/shop-schema.test.ts`: `shopBranchSchema` rejects `'abc'`; `shopSearchSchema.parse({})` → `{ q: '' }`; 81-char q rejected.

- [ ] **Step 2: Run** `pnpm test:db tests/db/shop.db.test.ts` and `pnpm vitest run tests/unit/shop-schema.test.ts` — Expected: FAIL (modules missing).

- [ ] **Step 3: Implement** `schema/shop.ts`, then `prisma/helper/shop.ts` (one Prisma `where` builder `sellableAt(branchId): Prisma.ProductWhereInput` used by every query) and `services/shop.ts`. Images: lowest `sort_order`; category image via `catalogPhotoUrl(imageKey)`. `resolveShopBranch` uses `shopBranchSchema.safeParse` before any query. Search: Prisma `contains` + `mode: 'insensitive'`; if the `%`/`_` test fails, escape them explicitly.

- [ ] **Step 4: Run** both test files → PASS; `pnpm test`, `pnpm test:db` → all pass.

- [ ] **Step 5: Stage.**

---

### Task 3: Branch switch API

**Files:**
- Create: `app/api/shop/branch/route.ts`
- Test: `tests/unit/shop-branch-route.test.ts`

**Interfaces:**
- Consumes: `shopBranchSchema`, `listOfferedBranches()`.
- Produces: `POST /api/shop/branch` body `{ branchId }` → `200 { ok: true }` + `Set-Cookie: shop_branch=<id>; Max-Age=31536000; Path=/; HttpOnly; SameSite=Lax`; `400` bad body; `404 { error: 'NOT_FOUND' }` when the id isn't an offered branch. Constant `SHOP_BRANCH_COOKIE = 'shop_branch'` exported from `schema/shop.ts`.

- [ ] **Step 1: Write failing tests** (mock `services/shop`): offered id → 200 and the cookie header contains `shop_branch=`, `Max-Age=31536000`, `HttpOnly`, `SameSite=Lax`; paused id (not in list) → 404; `{ branchId: 'x' }` → 400.
- [ ] **Step 2: Run** `pnpm vitest run tests/unit/shop-branch-route.test.ts` — Expected: FAIL (route missing).
- [ ] **Step 3: Implement** with `withApi`; set the cookie on the `Response` via `cookies()` from `next/headers`.
- [ ] **Step 4: Run** → PASS; `pnpm test` → all pass.
- [ ] **Step 5: Stage.**

---

### Task 4: Browse layout and pages

**Files:**
- Create: `app/(browse)/layout.tsx`, `app/(browse)/page.tsx`, `app/(browse)/categories/page.tsx`, `app/(browse)/category/[slug]/page.tsx`, `app/(browse)/products/[id]/page.tsx`, `app/(browse)/search/page.tsx`, `app/(browse)/not-found.tsx`, `app/(browse)/_components/` (`browse-header.tsx`, `branch-chip.tsx` (client), `bottom-nav.tsx` (client, active item), `category-tile.tsx`, `product-card.tsx`, `soon-tile.tsx`, `hero.tsx`), `app/manifest.ts`
- Delete: `app/(shop)/page.tsx`, `app/(shop)/categories/`, `app/(shop)/category/`, `app/(shop)/products/`, `app/(shop)/search/`; remove `ProductPage` from `app/(shop)/_components/pages.tsx`
- Modify: `app/(shop)/layout.tsx` + `components/shopper/shop-shell.tsx` (§6: "not open yet" decided by `resolveShopBranch(...) === null`, passed as a prop from the server layout)
- Test: `tests/e2e/shop-browse.spec.ts`

**Interfaces:**
- Consumes: everything Task 2 produces; `POST /api/shop/branch` from Task 3; `UNIT_LABEL`.
- Layout reads `cookies().get(SHOP_BRANCH_COOKIE)`, calls `resolveShopBranch`; null → render the existing "The online shop is not open yet" screen (move `ShopNotReady` to an exported component both layouts use).

Fixed copy: hero **"Fresh Meat Delivered to Your Home"**; chip **"Prices for {branch name}"**; empty home **"No products online at {branch name} yet"**; search placeholder **"Search meat, grocery, or essentials…"**; not found **"This item isn't available at {branch name}"** + link "Back to home"; bottom bar **Home, Categories, Cart, Orders, Account** (`/`, `/categories`, `/cart`, `/my-orders`, `/account`); shown below 768 px, the same links in the header at ≥768 px. Price: `peso(priceCents)` + ` / ${UNIT_LABEL[unit]}`. No-photo tile: category colour (fallback `var(--primary)`) with the name's first letter in white. Names clamp to 2 lines (`line-clamp-2`). Search submits as a GET form to `/search?q=`. Branch chip opens a sheet listing `listOfferedBranches()`; picking one POSTs, then `router.refresh()`. Below the tiles, a **"Popular here"** row of `listPopular` cards. The Category page shows subcategory filter chips ("All" + each subcategory) that filter client-side by `categoryId`. Hero image: main photo of the first popular product if any, else gradient only.

- [ ] **Step 1: Write the failing e2e** `tests/e2e/shop-browse.spec.ts` (mobile viewport 375×812, test DB on 3101; fixture via SQL like `products.spec.ts`, tagged `E2E Shop ${STAMP}`, wiped in `afterAll`): branches X and Y, shown category `E2E Shop Cat ${STAMP}` (name padded to 60 chars for Review Focus 4), product `Pork Belly ${STAMP}` at X only (price 34000, kg), product at Y only.
  - Home with cookie X: heading text "Fresh Meat Delivered to Your Home"; a tile named the category; tiles "Promos", "Reorder", "Track Order" each with "Coming soon"; bottom nav has 5 links; the tile's bounding box width ≤ 375.
  - Tap the category tile → URL `/category/<slug>`, card "Pork Belly …" with "₱340.00 / kg".
  - Open the product → button "Online ordering opens soon" is disabled.
  - Switch branch to Y via the chip while on that product → page shows "This item isn't available at Y…".
  - Search `Pork Belly ${STAMP}` on Y → no results; on X → 1 result.
  - Cookie `shop_branch=garbage` → home loads (status 200) with chip "Prices for" the default branch.
  - Screenshot `test-results/shop-home-mobile.png`.
- [ ] **Step 2: Run** `E2E_BASE_URL=http://localhost:3101 pnpm test:e2e:testdb tests/e2e/shop-browse.spec.ts` — Expected: FAIL (heading not found).
- [ ] **Step 3: Build the layout, components and pages** to the copy above. Category/product pages call `notFound()` on null. `app/manifest.ts`: name "Jovanne's Meat Shop", `display: 'standalone'`, `background_color` and `theme_color` `#e10600`, icon `/icon.png`.
- [ ] **Step 4: Run** the e2e → PASS; also `tests/e2e/products.spec.ts` → still 3/3; `pnpm test`, `pnpm test:db`, `npx tsc --noEmit` → pass. Read `shop-home-mobile.png` and compare with the client reference layout.
- [ ] **Step 5: Stage** (exclude `next-env.d.ts`, `test-results/`).
