# Simple iBS import and Add product: design

Date: 2026-12-15. Status: **Approved by Bea and built. Not committed yet.**
Replaces the import parts of `2026-12-09-products-ibs-import-design.md` (class mapping, re-import updates).

## Why
- The webapp is the main system; the iBS POS only prints receipts (Bea, 2026-12-15).
- The import was built when iBS owned the products: a class table, Save mapping, then Import, and every re-import
  overwrites product details. Bea: "why its so complicated to import products?"
- Save mapping also fails on production: it makes one database trip at a time (about 0.1 s each) and passes the
  5-second limit.

## Bea's decisions
1. **New items start in the webapp.** Staff click Add product, then type the same item into iBS.
   The import is mostly a one-time setup for the items already in iBS.
2. **Shoppers see the shop's own categories**, not the iBS classes.
   Beef, Pork, Chicken, Processed, Rice, Pet food. Rice and Pet food are separate. Can be renamed in Categories.
3. **₱1 items (BBQ, GROCERY, LAMAS) are imported, but inactive.**
4. **The import list is grouped by category**, with the number of items in each. Clicking a category shows its products
   with price and UOM. Products with warnings are shown too. Name, price and UOM can be edited before importing.

## Not doing
- No link between the webapp and the iBS database. No writing to iBS.
- No Excel files. CSV / tab-separated only, as now.
- No stock import. Stock comes in through Inventory > Receiving.
- No database change (no migration).

## Approaches considered
| | Trade-off |
|---|---|
| **1. Items grouped by category, filled in by the app, one Import button (picked)** | Replaces the class table. Each item can be fixed on its own. |
| 2. Keep the class table, fill it in automatically | Less work, but FROZEN (48 items) can only go to one category. Conflicts with decision 2. |
| 3. Import everything without a category, sort it later in Products | Shortest import, but 88 products to open one by one. |

## Part 1: the import screen

```
Import from iBS                                        [ Choose file ]
88 items found · 88 will be added · 0 already in the webapp

v Needs checking (4)
  Add  Product name          Price     UOM     Category            Storage
  [x]  [(no match)       ]   [45.00]   [pc v]  [Pick a category v] [Frozen v]  Pick a category
  [x]  [Lamas            ]   [1.00 ]   [pc v]  [No category     v] [Shelf  v]  ₱1 price: imported as inactive
  [x]  [(blank price)    ]   [     ]   [pc v]  [Pork            v] [Fresh  v]  Enter a price
  ...

> Beef        9 items
v Chicken     7 items
  Add  Product name          Price     UOM     Category            Storage
  [x]  [Atay             ]   [180.00]  [kg v]  [Chicken         v] [Fresh  v]
  [x]  [Marinated Chicken]   [120.00]  [pc v]  [Chicken         v] [Fresh  v]
  ...
> Pork       14 items
> Processed  31 items
> Rice        6 items
> Pet food    3 items

                                             [ Import 88 products ]
```
(`>` is closed, `v` is open. The counts are examples.)

**Category groups**
- Each category is one row showing its name and number of items. Click it to open or close its products.
  All start closed, so the first view is short. Counts cover every item in the group; unticked ones are noted ("9 items, 1 not ticked").
- Changing a product's category moves it to that group, and both counts change at once.
- Categories with no items are not shown.

**Needs checking** is the first group and starts open. It is hidden when there is nothing to check.
- A product with a warning shows here only, not also in its category, so nothing is counted twice. It has the same editable fields, plus the reason.
- Must be fixed or unticked before Import: no category on an active item, price missing or not a number, price with more than
  2 decimals, unit missing or unknown, empty name.
- Only a notice, Import still works: ₱1 or ₱0 price, or marked inactive in iBS. Both are imported as inactive.
- A fixed product stays in this group, marked "Fixed", so it doesn't jump away while someone is typing.
- Rows with no item code, or a code used twice in the file, can't be fixed here. They are listed by line number and not imported.

**Editing**
- Editable in every group: product name (what shoppers see), price, UOM (kg or pc), category, storage, and the Add tick.
- Shown but not editable: item code and the iBS receipt name, in small text under the product name.
- Edits are kept only on this screen until Import is pressed. Choosing another file or leaving the page loses them, and the page warns first.
- Giving a ₱1 item a real price makes it active, unless iBS marks it inactive.
- Edits do not change iBS. If a price or UOM was changed, the finished screen lists those items under "Also change these in iBS".

**Rules**
- It only adds. An item whose code is already in the webapp is skipped and never changed. Running it twice is safe.
- Unticked items are not imported. They can be imported later with the same file.
- New products start offline at every active branch, at the price on the screen, with a price-history row.
- The server checks the edited values again and reads the rest from the file. The plan's product limit still applies.
- Nothing is saved until Import is pressed; then everything is saved together or nothing is.

**Permissions:** Import and Add product need products create; Edit needs products update. Creating categories during an
import still needs categories create.

**Inactive on import:** price of ₱1 or less (after edits), or marked inactive in iBS.

**Category guess, first match wins**
1. Class: BEEF → Beef. PORK, FROZEN JOWL → Pork. MANOK → Chicken. CHORIZO → Processed. RICE → Rice. DOGFOOD → Pet food.
2. Processed word in the name: POPPERS, NUGGET, HOTDOG, TOCINO, LONGGANISA, CHORIZO, HAM, BACON, BEEFIES, SIOMAI, TAPA.
3. Meat word in the name: BEEF, PORK, CHICKEN, MANOK.
4. Otherwise: "Pick a category".

₱1 items get "No category". Names are matched as whole words, any case.

**Storage guess:** FROZEN, FROZEN JOWL, CHORIZO, JMS PRODUCT → Frozen. RICE, DOGFOOD, GROCERY, LAMAS → Shelf.
Everything else → Fresh. Any row can be changed.

**Categories:** only the ones used are created, as top-level and hidden from shoppers. An existing top-level
category with the same name (any case) is reused. Staff can also pick any category that already exists.

**The error fix:** products, categories, branch rows and history are saved in grouped writes. The number of database
trips must not grow with the number of items. The class table, Save mapping and its route are removed. The
`pos_class_maps` table stays, unused, so no migration is needed.

## Part 2: Add product and Edit product

**Add product** (button on Products)
- Required: receipt name, display name, category, storage, unit (kg or piece), price.
- Optional: barcode, senior/PWD discount, tax code, description, size.
- The item code is given automatically (changed 2026-12-15, approved by Bea): the lowest missing number, counting from the lowest code in use, else the last number + 1. It is final on saving.
- The price is set at every active branch; change it per branch in Price Lists. Starts active and offline.
- After saving, a card shows "Now type this into iBS" with the code, receipt name, unit and price.

**Edit product:** the "From iBS (read only)" block becomes editable, because the webapp now owns these fields:
receipt name, barcode, tax code, senior/PWD discount, and an **Active** switch. Item code and unit stay locked:
the code is the link to iBS, and changing the unit would change the meaning of stock and prices.
- Turning Active off also takes the product offline at every branch.
- Going online is refused while the price is ₱1 or less: "Set a real price in Price Lists first". This stops anyone
  selling BBQ for ₱1.

## Part 3: new branches
Today the import is what gives a newly opened branch its product rows. With add-only imports that would stop, so
creating or reactivating a branch adds the missing rows itself: offline, with the price copied from the branch with
the lowest code, and a price-history row. Same rule as now, different moment.

## Calls Claude made (correct any of these)
1. Items marked inactive in iBS are imported as inactive, the same as the ₱1 items. Earlier in chat: left out.
2. ₱0 items are treated like ₱1 items.
3. "KRUNCHY CHICKEN POPPERS" goes to Processed, not Chicken.
4. Item code and unit can't be edited after saving.
5. Only kg and piece are offered, because iBS only has Kilo and PC.
6. Category and storage can be edited in the import list too, not just name, price and UOM.
7. A product with a warning shows under Needs checking only, not twice.

## To check with the shop
- iBS must let staff type their own item code, so both systems match. The export has a typed code (`KCP`), so it
  looks possible.
- Is JMS PRODUCT stored frozen?

## Testing
- Unit: guesses, grouping and counts, warnings, edited values, inactive rule, add-only plan, Add and Edit validation.
- Database (Neon **test** branch only): import, running it twice, all-or-nothing, category reuse, new-branch rows, and
  a check that the number of queries is the same for 10 and 100 items.
- Browser on port 3101: open a category, edit a name, price and UOM, fix a warning, full import, Add product, switching an inactive product on.
- Bea runs the real import on production.

## Build order
1. Import screen and grouped saving (removes the error). 2. Add and Edit product. 3. New-branch rows.
All three ship together, so a new branch is never left without products.
