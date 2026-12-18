-- Undo of 20261215120000_physical_counts: puts the old names back. Deploy the old code at the same time.
ALTER TABLE "physical_counts" RENAME TO "stock_counts";
ALTER TABLE "physical_count_lines" RENAME TO "stock_count_lines";
ALTER TABLE "stock_count_lines" RENAME COLUMN "physical_count_id" TO "stock_count_id";
ALTER TABLE "inventory_movements" RENAME COLUMN "physical_count_id" TO "stock_count_id";

-- Keys (renaming a primary key also renames its index)
ALTER TABLE "stock_counts" RENAME CONSTRAINT "physical_counts_pkey" TO "stock_counts_pkey";
ALTER TABLE "stock_counts" RENAME CONSTRAINT "physical_counts_branch_id_fkey" TO "stock_counts_branch_id_fkey";
ALTER TABLE "stock_counts" RENAME CONSTRAINT "physical_counts_counted_by_fkey" TO "stock_counts_counted_by_fkey";
ALTER TABLE "stock_count_lines" RENAME CONSTRAINT "physical_count_lines_pkey" TO "stock_count_lines_pkey";
ALTER TABLE "stock_count_lines" RENAME CONSTRAINT "physical_count_lines_physical_count_id_fkey" TO "stock_count_lines_stock_count_id_fkey";
ALTER TABLE "stock_count_lines" RENAME CONSTRAINT "physical_count_lines_branch_product_id_fkey" TO "stock_count_lines_branch_product_id_fkey";
ALTER TABLE "inventory_movements" RENAME CONSTRAINT "inventory_movements_physical_count_id_fkey" TO "inventory_movements_stock_count_id_fkey";

-- Indexes
ALTER INDEX "physical_counts_branch_id_idx" RENAME TO "stock_counts_branch_id_idx";
ALTER INDEX "physical_counts_counted_by_idx" RENAME TO "stock_counts_counted_by_idx";
ALTER INDEX "inventory_movements_physical_count_id_idx" RENAME TO "inventory_movements_stock_count_id_idx";

-- Postgres 18 also names NOT NULL constraints; older versions have none, so this loop does nothing there.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT conrelid::regclass AS tbl, conname FROM pg_constraint
    WHERE contype = 'n' AND conrelid IN ('"stock_counts"'::regclass, '"stock_count_lines"'::regclass) AND conname LIKE 'physical\_count%'
  LOOP
    EXECUTE format('ALTER TABLE %s RENAME CONSTRAINT %I TO %I', r.tbl, r.conname, replace(r.conname, 'physical_count', 'stock_count'));
  END LOOP;
END $$;

-- The module description, only if nobody changed it
UPDATE "feature_flags" SET "description" = 'Inventory: batches, expiry, receiving, stock counts' WHERE "description" = 'Inventory: batches, expiry, receiving, physical counts';
