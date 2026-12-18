# Product page with tabs

Status: approved by Bea on 2026-12-15.

**Why:** see everything about one product in one place, instead of looking in Inventory, Receiving and Price Lists.

**What:** clicking a product opens its own page, `/internal/catalog/products/[id]`, with tabs:

| Tab | Shows | Source | Needs |
|---|---|---|---|
| Details | the edit form | products | products: read + update |
| Inventory movement | stock in and out, newest first (at most 500) | inventory_movements | inventory: read |
| Cost movement | the first delivery, then each time the unit cost changes, per branch | receiving_lines of posted receivings | inventory: read |
| Price movement | price changes, newest first (at most 500) | audit_logs `price_change` | branch_products: read |
| Suppliers | who delivered it, last delivery, last cost, total received | receivings | inventory: read |

Branch staff see only their own branch. The list keeps its search and filters when you come back.

**Approaches:** a full page (picked: room for tables) or tabs in the side panel (too narrow).

**Not included:** a chosen main supplier per product (needs a database change). No migration in this change.

## Delete product (approved by Bea on 2026-12-15)

- In the Details tab, for people with products: delete. It asks first; there is no undo.
- Only a product with no orders, deliveries, stock movements, transfers, physical counts or discounts. Any other is refused with the reason; staff switch it to Inactive.
- Deletes the product, its photos and its prices. audit_logs keeps who deleted it and its code and name.
- Its item code becomes free again (see lib/item-code.ts). Staff delete it in iBS too.
