# Customer theme and real browsing (design)

**Date:** 2026-12-15 · **Status:** for Bea's approval · **Repo:** freshmart-production, branch `feature/production`

## Why
The client (Ma'am JC) sent two reference apps and wants **her colours** and **that mobile layout** on the customer side.
Bea chose to build **real working screens** (not a mockup), starting with what the database can already back:
products, categories, branches and per-branch prices from iBS.

## What Bea decided
- Colours: red **#E10600**, near-black **#1A1A1A**, light grey **#F5F5F5**.
- Approach **A**: theme first, then the mobile home and the browse screens on the real database.
  Promos, Reorder and Track Order show "Coming soon" until those features exist.
- Real screens, not a mockup.
- **Whole site** takes the new palette: customer side and back office (Bea, 2026-12-15).

## Goals
1. One place for colours: every customer-side colour comes from theme variables (CSS custom properties),
   so the platform admin's theme settings (supervisor spec §9, a later phase) only need to change those variables.
2. The new palette everywhere (customer side and back office share `app/globals.css`).
3. Mobile home like the references: search bar, red hero banner, category tiles, feature tiles, bottom navigation.
4. Real browse screens: Home, Categories, Category, Product, Search, showing only products that are **online at the
   customer's branch**, with that branch's price.

## Non-goals
- Cart, checkout, orders, payments, wallet, addresses, delivery zones (stay on the demo store until their phase).
- Promos (needs discounts), Reorder (needs orders), Track Order map (needs riders and orders).
- The platform admin theme editor and DB-stored theme (supervisor plan puts theme after orders).
- New logo work. Jovanne's logo and name stay.

## Anti-goals (a failure even if it works)
- Copying the reference brands: no "MEATSUKI"/"KarneKo" names, logos or artwork. Only the colours and the layout idea.
- Showing a product a shopper can't actually get at their branch (offline, inactive in iBS, price ₱0, or no category).
- A splash screen that delays every page load in the browser.
- Hardcoded colours left in customer components after the theme step (grep stays clean).

## Constraints
- Next.js 16 App Router; server pages read via `services/` + `prisma/helper/` (no server actions; API routes only for client fetches).
- Zod for any input (search query, branch id). Wording: "Login" / "Sign up", never "sign in" / "register".
- Prices come from `branch_products.price_cents` (iBS). Never editable here.
- Customer pages are public (no login needed to browse).

## Approaches considered
- **A. Theme + real browsing (chosen).** About 2–3 days. Real data; theme work needed anyway.
- B. Restyle the demo screens. About 1 day, but fake data and redone later.
- C. Everything incl. cart/checkout/orders/tracking. Weeks; blocked on payments, inventory, riders.

## Design

### 1. Theme
- `app/globals.css` gets the palette as variables: `--primary: #e10600`, `--brand-ink: #1a1a1a`,
  `--background: #f5f5f5`, plus `--primary-foreground: #ffffff`, a darker `--primary-hover` and a soft
  `--primary-soft` tint for badges. The old copper accent maps to `--primary` (the client palette has no copper).
- Replace hardcoded hex values in `app/(shop)/**` and `components/shopper/**` (≈380× `#c8151d`, ≈300× `#2a2322`,
  copper, cream) with Tailwind theme classes (`bg-primary`, `text-brand-ink`, …).
- The back office already uses theme variables, so it picks up the palette from the same file.
- Check: `grep -rEi "#(c8151d|ec1b26|2a2322|ae754d|faf6f2)" app components` returns nothing.

### 2. Branch for browsing (see §7 for the switch mechanics)
- Shoppers browse **one branch at a time**. Branch = cookie `shop_branch` (branch id).
- Default: the first active branch (by code). A branch chip under the search bar opens a list of active branches
  to switch. *(Bea's call needed only if she wants location-based choice; addresses/zones come later.)*
- Paused/closed branches are not offered. If the cookie points at one, fall back to the default.

### 3. Mobile home (≤ 768 px; desktop keeps a wider version of the same blocks)
```
[ Jovanne's logo ]                    [bell]
[ Search meat, grocery, or essentials… ]
[ Branch: Digos ▾ ]
┌ red hero ──────────────────────────────┐
│ Fresh Meat Delivered to Your Home       │  (photo right)
└─────────────────────────────────────────┘
[ cat tile ][ cat tile ][ cat tile ]   ← real top-level categories shown in app, with products online here
[ cat tile ][ Promos* ][ Reorder* ][ Track Order* ]   * = "Coming soon"
Popular here (product cards)
────────────────────────────────────────────
Home | Categories | Cart | Orders | Account      ← bottom bar, red active item
```
- Category tile: category photo if set, else its colour with the first letter; label = category name.
  Only top-level categories with `is_active` (shown in app) **and** at least one sellable product at the branch.
- Hero: fixed copy and a stock-free gradient + the shop's own product photo if one exists; no reference artwork.
- "Popular here": up to 8 sellable products at the branch, newest import first (no sales data yet).
- Bottom bar: Cart and Orders open the existing demo screens for now; Account uses the real login.

### 4. Browse screens (real data)
- **Categories:** all shown-in-app top-level categories with sellable products here; tap → Category.
- **Category:** its products and its subcategories' products, sellable here, sorted by name; filter chips for subcategories.
- **Product:** photos (main first), display name, price per kg / per piece, description, size, cut options offered,
  weight choices for kg items, "SC/PWD eligible" note. Ordering button shows **"Online ordering opens soon"** (disabled).
- **Search:** name or code contains the query (case-insensitive), sellable here, max 50 results; empty query shows nothing.
- "Sellable here" = product active in iBS, has a category, branch row exists with `is_available = true` and `price_cents > 0`.

### 5. Splash
- No in-browser splash. A web app manifest (`app/manifest.ts`) with `background_color` and `theme_color` `#e10600`
  and the Jovanne's icon, so the phone shows a red splash when the site is installed to the home screen.

### 6. Shell
- `ShopShell` stops using the demo store's branch list to decide "not open yet"; it shows that page only when the
  database has **no active branch**.

### 7. Rules settled after the builder check *(Claude's calls unless marked)*
- **Category visibility:** a product has one category (`product_categories`, set by the editor). It is listed when that
  category is shown in app (`categories.is_active`, the admin's "Show in app") **and**, for a subcategory, its parent
  is shown too. A hidden parent hides its subcategories and their products.
- **Images:** a product's main photo = lowest `sort_order` (`product_images.url`, already a public catalog URL).
  No photo → a tile in its category's colour with the first letter. Category tiles use `catalogPhotoUrl(imageKey)`.
- **"Popular here" order:** `products.last_imported_at` desc, then name.
- **Branch:** prices are the same at every branch today (one iBS price copied to all), so the default branch only
  changes *availability*. The chip always reads "Prices for {branch}". The switcher calls
  `POST /api/shop/branch` (Zod-checked id of an active branch), which sets the `shop_branch` cookie (1 year, lax).
  Offered branches: `status = active` and delivery **or** pickup enabled.
- **Demo shell:** the real browse pages use a new light shell (header, search, branch chip, bottom bar) that reads only
  the cookie branch. Cart, checkout, orders and account keep the existing demo shell untouched until their phase.
- **Routes:** the real pages replace `app/(shop)` home, `categories`, `category/[id]`, `products/[id]` and `search`.
  Old demo ids simply 404.
- **Navigation:** bottom bar on screens < 768 px; on wider screens the same five links sit in the header.
- **Light theme only** (supervisor spec: lighter design); no dark-mode values.
- **Product page:** cut options = the product's own `product_cut_options` that are active; SC/PWD note from
  `products.special_discount_eligible`; kg items show "per kg", piece items "per pc"; no per-piece estimate.

## Edge cases to test
- Branch cookie for a deleted/paused branch → default branch.
- A category hidden from shoppers → no tile, no Category page (404).
- A product online at branch A only → not listed when browsing branch B.
- Product price ₱0 or inactive in iBS while still online → not listed.
- Search with `%` or `_` → treated as text.
- No active branches → "The online shop is not open yet".

## Left to the builder
- Exact spacing and icon choices, within the reference layout and the theme tokens.
- How to split the large `browse-screens.tsx` into server pages + `_components`.
- Desktop layout of the same blocks.
