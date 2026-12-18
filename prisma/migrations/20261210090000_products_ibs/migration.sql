-- Products from iBS POS: POS-owned columns on products, iBS class -> category map, import log.
-- Additive. Rollback:
--   DROP TABLE "pos_imports"; DROP TABLE "pos_class_maps";
--   ALTER TABLE "products" DROP CONSTRAINT "products_updated_by_id_fkey";
--   ALTER TABLE "products" DROP COLUMN "pos_name", DROP COLUMN "pos_tax_code",
--     DROP COLUMN "last_imported_at", DROP COLUMN "updated_by_id";

-- pos_name is NOT NULL with no backfill, so the table must be empty (it is when this was written).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "products") THEN
    RAISE EXCEPTION 'products is not empty; stop and ask';
  END IF;
END $$;

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "last_imported_at" TIMESTAMPTZ,
ADD COLUMN     "pos_name" TEXT NOT NULL,
ADD COLUMN     "pos_tax_code" TEXT,
ADD COLUMN     "updated_by_id" UUID;

-- CreateTable
CREATE TABLE "pos_class_maps" (
    "pos_class" TEXT NOT NULL,
    "category_id" UUID,
    "storage" "storage_type",
    "skip" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "pos_class_maps_pkey" PRIMARY KEY ("pos_class")
);

-- CreateTable
CREATE TABLE "pos_imports" (
    "id" UUID NOT NULL,
    "file_name" TEXT NOT NULL,
    "file_hash" TEXT NOT NULL,
    "created" INTEGER NOT NULL,
    "updated" INTEGER NOT NULL,
    "unchanged" INTEGER NOT NULL,
    "skipped" INTEGER NOT NULL,
    "errors" INTEGER NOT NULL,
    "went_offline" INTEGER NOT NULL,
    "imported_by_id" UUID NOT NULL,
    "imported_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pos_imports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pos_class_maps_category_id_idx" ON "pos_class_maps"("category_id");

-- CreateIndex
CREATE INDEX "pos_imports_imported_by_id_idx" ON "pos_imports"("imported_by_id");

-- CreateIndex
CREATE INDEX "pos_imports_imported_at_idx" ON "pos_imports"("imported_at");

-- CreateIndex
CREATE INDEX "products_updated_by_id_idx" ON "products"("updated_by_id");

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_class_maps" ADD CONSTRAINT "pos_class_maps_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_imports" ADD CONSTRAINT "pos_imports_imported_by_id_fkey" FOREIGN KEY ("imported_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

