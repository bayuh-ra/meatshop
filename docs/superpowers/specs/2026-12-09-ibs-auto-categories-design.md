# Create categories from iBS classes (short design)

Adds to: `2026-12-09-products-ibs-import-design.md` (import screen, class mapping).

## Why
Production has no categories, and every iBS class must point at an existing category before an import can run.
Bea wants the import to make the categories itself instead of building them by hand first.

## What Bea decided
- **Both:** one button that turns every unmapped class into its own category, **and** a "+ New category" choice in each
  class row so several classes can share one new category (e.g. FROZEN and FROZEN JOWL → "Frozen").

## Approaches considered
- **A. One category per class, one click.** Fast. Odd shopper names ("Lamas") until tidied.
- **B. "+ New category" per row while mapping.** Allows grouping. More clicks.
- **Chosen: both (A as a button, B in every row).**
- Not chosen: reading a category table from iBS. iBS only gives a class name per item. Bea also asked
  for nothing more than this.

## How it works
1. Class table, Category select: a new first option **"+ New category"**. Picking it shows a name box,
   pre-filled with the class in title case (`JMS PRODUCT` → "Jms Product"). The name can be edited. Storage is still required.
2. Button above the table: **"New category for each unmapped class"**. It sets every row that has no category and is not
   "Don't import" to "+ New category" with its default name. Rows already mapped are left alone. Storage
   defaults to Fresh / chilled for rows with none picked (Bea can change it before saving).
3. **Save mapping** creates the new categories, then saves the mapping, in one transaction:
   - Rows with the same new name (case-insensitive) share **one** new category. That is how grouping works.
   - A new name matching an existing top-level category reuses that category instead of making a duplicate.
   - New categories: top level, a colour from a fixed palette taken in turn, **hidden from shoppers**
     (`showInApp` off), cold chain on unless storage is Shelf-stable. Code, slug and sort order follow
     the normal create rules (`services/categories.ts`).
4. After saving, the preview refreshes and the toast says "Mapping saved · N categories created".

## Permissions
- Saving mappings needs `products:update` (as today).
- Creating categories also needs `categories:create`. Without it, the "+ New category" option and the
  button are hidden, and the API refuses a new-category row with 403 "You can't create categories".

## Not doing
- No change to products, prices or the import itself.
- No sub-categories created automatically (nest them later on the Categories screen).
- No photos or descriptions on the new categories.

## Edge cases to test
- Two rows with the same new name → one category, both classes mapped to it.
- New name equal to an existing category (any case) → reused, not duplicated.
- Blank new name → "Enter a category name".
- Save twice (double click) → no duplicate categories.
- Admin without `categories:create` → option hidden; the API returns 403.
