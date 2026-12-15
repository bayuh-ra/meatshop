# Products page like the demo, and Add product as a pop-up (2026-12-16)

Approved by Bea on Dec 16. No database change.

- The list shows one branch at a time. The branch picker appears with two or more open branches; locations are never listed.
- "Needs a look" cards count and filter: out of stock (nothing on hand, expired stock left out), low stock (at or below the restock level), hidden from app, price override (branch price differs from the base price; products without a base price never count) and missing photo.
- Categories are the top-level ones in the customer app order. Sub-category products count under their parent.
- Sorting by lowest stock compares how far each product is above its restock level.
- The pencil opens the same price pop-up as Price Lists, so history and the "someone changed this price" check are the same.
- Show or hide for many products (`PATCH /api/admin/products/online`) saves the ones that can be sold and names the rest with the reason.
- Make inactive asks first, because it hides the product at every branch. Making it active again leaves it hidden.
- Filters, sort and branch are kept in the page address.
- Add product opens in a pop-up. A click beside it does nothing; closing a half-typed form asks first.
- Left out from the demo: the featured star (needs a database change), export and duplicate.
- The catalog tabs now sit under the title on every catalog screen, with Import from iBS for people who can add products.
