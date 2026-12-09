-- Categories master list: auto code (0001…), description, colour, cold chain, created/updated by.
-- Rollback (manual):
--   ALTER TABLE "categories" DROP CONSTRAINT "categories_created_by_id_fkey", DROP CONSTRAINT "categories_updated_by_id_fkey";
--   DROP INDEX "categories_code_key";
--   ALTER TABLE "categories" DROP COLUMN "code", DROP COLUMN "cold_chain_required", DROP COLUMN "color",
--     DROP COLUMN "created_by_id", DROP COLUMN "description", DROP COLUMN "updated_by_id",
--     ALTER COLUMN "is_active" DROP DEFAULT;
--   DROP TYPE "category_color"; DROP FUNCTION next_category_code(); DROP SEQUENCE "category_code_seq";

-- Guard: the table must be empty (checked 2026-12-09), so "code" can be added as NOT NULL without a backfill.
DO $$ BEGIN
  IF (SELECT count(*) FROM "categories") > 0 THEN RAISE EXCEPTION 'categories is not empty; stop and ask'; END IF;
END $$;

CREATE SEQUENCE IF NOT EXISTS "category_code_seq";

-- 0001, 0002, … 9999, 10000 (never truncated).
CREATE OR REPLACE FUNCTION next_category_code() RETURNS text LANGUAGE plpgsql AS $$
DECLARE n bigint := nextval('category_code_seq');
BEGIN RETURN lpad(n::text, greatest(4, length(n::text)), '0'); END $$;

-- CreateEnum
CREATE TYPE "category_color" AS ENUM ('red', 'copper', 'gold', 'plum', 'teal', 'blue', 'grey');
-- AlterTable
ALTER TABLE "categories" ADD COLUMN     "code" TEXT NOT NULL DEFAULT next_category_code(),
ADD COLUMN     "cold_chain_required" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "color" "category_color",
ADD COLUMN     "created_by_id" UUID,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "updated_by_id" UUID,
ALTER COLUMN "is_active" SET DEFAULT true;
-- CreateIndex
CREATE UNIQUE INDEX "categories_code_key" ON "categories"("code");
-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
