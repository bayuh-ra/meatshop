-- Inventory transfers between branches (spec 2026-12-15 §7), plus two stock-take fixes.
-- Approved for the Neon TEST branch only. Production waits for Bea + supervisor.
--
-- 1. stock_transfers + stock_transfer_lines, enum transfer_status.
-- 2. movement_type gains transfer_out, transfer_in; inventory_movements gains nullable transfer_id.
-- 3. stock_count_lines.counted_qty becomes nullable (NULL = not counted yet; the old -1 sentinel becomes NULL)
--    and gains a nullable expiry_date (the new batch's expiry when stock is found and no batch is in date).
--
-- Rollback: down.sql next to this file (refuses while any transfer movement exists: the ledger is append-only).

-- CreateEnum
CREATE TYPE "transfer_status" AS ENUM ('requested', 'dispatched', 'received', 'cancelled');

-- AlterEnum (PostgreSQL 12+ allows ADD VALUE inside the migration transaction; the values are not used here)
ALTER TYPE "movement_type" ADD VALUE 'transfer_out';
ALTER TYPE "movement_type" ADD VALUE 'transfer_in';

-- AlterTable
ALTER TABLE "inventory_movements" ADD COLUMN "transfer_id" UUID;

-- AlterTable: stock take fixes
ALTER TABLE "stock_count_lines" ADD COLUMN "expiry_date" DATE,
ALTER COLUMN "counted_qty" DROP NOT NULL;

-- Backfill: the -1 "not counted yet" sentinel becomes NULL.
UPDATE "stock_count_lines" SET "counted_qty" = NULL WHERE "counted_qty" = -1;

-- CreateTable
CREATE TABLE "stock_transfers" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "from_branch_id" UUID NOT NULL,
    "to_branch_id" UUID NOT NULL,
    "status" "transfer_status" NOT NULL,
    "note" TEXT,
    "requested_by" UUID,
    "requested_at" TIMESTAMPTZ,
    "dispatched_by" UUID,
    "dispatched_at" TIMESTAMPTZ,
    "received_by" UUID,
    "received_at" TIMESTAMPTZ,
    "cancelled_by" UUID,
    "cancelled_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_transfers_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "stock_transfers_branches_differ" CHECK ("from_branch_id" <> "to_branch_id")
);

-- CreateTable
CREATE TABLE "stock_transfer_lines" (
    "id" UUID NOT NULL,
    "transfer_id" UUID NOT NULL,
    "branch_product_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "batches" JSONB,

    CONSTRAINT "stock_transfer_lines_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "stock_transfer_lines_quantity_positive" CHECK ("quantity" > 0)
);

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfers_number_key" ON "stock_transfers"("number");

-- CreateIndex
CREATE INDEX "stock_transfers_from_branch_id_idx" ON "stock_transfers"("from_branch_id");

-- CreateIndex
CREATE INDEX "stock_transfers_to_branch_id_idx" ON "stock_transfers"("to_branch_id");

-- CreateIndex
CREATE INDEX "stock_transfers_requested_by_idx" ON "stock_transfers"("requested_by");

-- CreateIndex
CREATE INDEX "stock_transfers_dispatched_by_idx" ON "stock_transfers"("dispatched_by");

-- CreateIndex
CREATE INDEX "stock_transfers_received_by_idx" ON "stock_transfers"("received_by");

-- CreateIndex
CREATE INDEX "stock_transfers_cancelled_by_idx" ON "stock_transfers"("cancelled_by");

-- CreateIndex
CREATE INDEX "stock_transfer_lines_transfer_id_idx" ON "stock_transfer_lines"("transfer_id");

-- CreateIndex
CREATE INDEX "stock_transfer_lines_branch_product_id_idx" ON "stock_transfer_lines"("branch_product_id");

-- CreateIndex
CREATE INDEX "inventory_movements_transfer_id_idx" ON "inventory_movements"("transfer_id");

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_transfer_id_fkey" FOREIGN KEY ("transfer_id") REFERENCES "stock_transfers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_from_branch_id_fkey" FOREIGN KEY ("from_branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_to_branch_id_fkey" FOREIGN KEY ("to_branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_dispatched_by_fkey" FOREIGN KEY ("dispatched_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_received_by_fkey" FOREIGN KEY ("received_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_cancelled_by_fkey" FOREIGN KEY ("cancelled_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfer_lines" ADD CONSTRAINT "stock_transfer_lines_transfer_id_fkey" FOREIGN KEY ("transfer_id") REFERENCES "stock_transfers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfer_lines" ADD CONSTRAINT "stock_transfer_lines_branch_product_id_fkey" FOREIGN KEY ("branch_product_id") REFERENCES "branch_products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
