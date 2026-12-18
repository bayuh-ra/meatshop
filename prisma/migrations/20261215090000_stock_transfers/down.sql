-- Rollback of 20261215090000_stock_transfers. NOT run by Prisma: run it by hand, on the intended database only,
-- inside one transaction (e.g. psql -1 -f down.sql), then the last statement lets `migrate deploy` re-apply it.
--
-- The stock ledger is append-only, so this refuses while any transfer movement exists: those rows would have
-- to be deleted (or retyped) first, which is a decision for Bea, not a script.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "inventory_movements" WHERE "transfer_id" IS NOT NULL OR "type"::text IN ('transfer_out', 'transfer_in')) THEN
    RAISE EXCEPTION 'inventory_movements has transfer rows; stop and ask before rolling back';
  END IF;
END $$;

-- Transfers (lines cascade).
ALTER TABLE "inventory_movements" DROP CONSTRAINT "inventory_movements_transfer_id_fkey";
DROP INDEX "inventory_movements_transfer_id_idx";
ALTER TABLE "inventory_movements" DROP COLUMN "transfer_id";
DROP TABLE "stock_transfer_lines";
DROP TABLE "stock_transfers";
DROP TYPE "transfer_status";

-- movement_type without transfer_out / transfer_in (Postgres cannot drop enum values: recreate the type).
ALTER TYPE "movement_type" RENAME TO "movement_type_old";
CREATE TYPE "movement_type" AS ENUM ('receiving', 'sale', 'refund_restock', 'adjustment', 'wastage', 'expiry_write_off', 'count_correction');
ALTER TABLE "inventory_movements" ALTER COLUMN "type" TYPE "movement_type" USING ("type"::text::"movement_type");
DROP TYPE "movement_type_old";

-- Stock take: back to NOT NULL with the -1 "not counted yet" sentinel; no line expiry date.
UPDATE "stock_count_lines" SET "counted_qty" = -1 WHERE "counted_qty" IS NULL;
ALTER TABLE "stock_count_lines" ALTER COLUMN "counted_qty" SET NOT NULL;
ALTER TABLE "stock_count_lines" DROP COLUMN "expiry_date";

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261215090000_stock_transfers';
