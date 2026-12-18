# Locations without a branch, and a fuller Add product (2026-12-16)

Approved by Bea on Dec 16.

## Locations
- A location only holds stock (e.g. a warehouse). It is a `branches` row with `type = 'storage'`, so receiving, transfers, counts and adjustments work unchanged.
- It needs only a name; the server gives it a code (`LOC-1`, `LOC-2`, ...).
- It is left out of Price Lists, the Products screens, the shop and the plan's branch limit. Its `branch_products` rows have price 0 and are never online.
- It can be closed only when it has no stock and no unfinished transfer.

## Product fields
- Sold by: per kilo, per pack or per piece. Fixed once saved.
- Per kilo: weight choices ticked from a shop-wide list (setting `weight_choices`, editable on the form), minimum weight, estimated weight per piece. Per pack: pack size or range (`size`).
- Base price and cost price with the margin: (price - cost) / price. After the first delivery the margin uses the latest delivery cost.
- Per branch: price (blank = base price), online, restock level. On the Details tab, changing the base price also changes branches that are at the base price. Price changes go into the price history and are refused when someone else changed the price first.
- Tax is the iBS code: VI (VAT In), VO (VAT Out), NV (Non-VAT, the default), VE (VAT Exempt). Stored only; nothing is computed from it yet.
- The cost price is not in the product list API, which branch staff can read.
- Date created, created by, date modified and modified by show on the product page.

## Database
Migration `20261216090000_locations_and_product_costs` adds `branches.type`, `products.base_price_cents` and `products.cost_price_cents`. `down.sql` undoes it and closes locations first. The code needs the migration: apply both together.
