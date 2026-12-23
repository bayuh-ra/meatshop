-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "slot_start" TIMESTAMPTZ;

-- CreateTable
CREATE TABLE "branch_hours" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "weekday" INTEGER NOT NULL,
    "open_minute" INTEGER NOT NULL,
    "close_minute" INTEGER NOT NULL,
    "is_closed" BOOLEAN NOT NULL,

    CONSTRAINT "branch_hours_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "branch_hours_branch_id_weekday_key" ON "branch_hours"("branch_id", "weekday");

-- CreateIndex
CREATE INDEX "orders_branch_id_slot_start_idx" ON "orders"("branch_id", "slot_start");

-- AddForeignKey
ALTER TABLE "branch_hours" ADD CONSTRAINT "branch_hours_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

