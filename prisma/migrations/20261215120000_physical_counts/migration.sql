-- "Stock take / stock count" becomes "physical count" everywhere. Renames only: no data is changed or removed.
ALTER TABLE "stock_counts" RENAME TO "physical_counts";
ALTER TABLE "stock_count_lines" RENAME TO "physical_count_lines";
ALTER TABLE "physical_count_lines" RENAME COLUMN "stock_count_id" TO "physical_count_id";
ALTER TABLE "inventory_movements" RENAME COLUMN "stock_count_id" TO "physical_count_id";

-- Keys (renaming a primary key also renames its index)
ALTER TABLE "physical_counts" RENAME CONSTRAINT "stock_counts_pkey" TO "physical_counts_pkey";
ALTER TABLE "physical_counts" RENAME CONSTRAINT "stock_counts_branch_id_fkey" TO "physical_counts_branch_id_fkey";
ALTER TABLE "physical_counts" RENAME CONSTRAINT "stock_counts_counted_by_fkey" TO "physical_counts_counted_by_fkey";
ALTER TABLE "physical_count_lines" RENAME CONSTRAINT "stock_count_lines_pkey" TO "physical_count_lines_pkey";
ALTER TABLE "physical_count_lines" RENAME CONSTRAINT "stock_count_lines_stock_count_id_fkey" TO "physical_count_lines_physical_count_id_fkey";
ALTER TABLE "physical_count_lines" RENAME CONSTRAINT "stock_count_lines_branch_product_id_fkey" TO "physical_count_lines_branch_product_id_fkey";
ALTER TABLE "inventory_movements" RENAME CONSTRAINT "inventory_movements_stock_count_id_fkey" TO "inventory_movements_physical_count_id_fkey";

-- Indexes
ALTER INDEX "stock_counts_branch_id_idx" RENAME TO "physical_counts_branch_id_idx";
ALTER INDEX "stock_counts_counted_by_idx" RENAME TO "physical_counts_counted_by_idx";
ALTER INDEX "inventory_movements_stock_count_id_idx" RENAME TO "inventory_movements_physical_count_id_idx";

-- Postgres 18 also names NOT NULL constraints; older versions have none, so this loop does nothing there.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT conrelid::regclass AS tbl, conname FROM pg_constraint
    WHERE contype = 'n' AND conrelid IN ('"physical_counts"'::regclass, '"physical_count_lines"'::regclass) AND conname LIKE 'stock\_count%'
  LOOP
    EXECUTE format('ALTER TABLE %s RENAME CONSTRAINT %I TO %I', r.tbl, r.conname, replace(r.conname, 'stock_count', 'physical_count'));
  END LOOP;
END $$;

-- The module description, only if nobody changed it
UPDATE "feature_flags" SET "description" = 'Inventory: batches, expiry, receiving, physical counts' WHERE "description" = 'Inventory: batches, expiry, receiving, stock counts';
