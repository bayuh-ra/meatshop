-- Cut & prep options master list: auto code (0001…), created/updated at and by, "offered on" categories.
-- Rollback (manual):
--   DROP TABLE "cut_option_categories";
--   ALTER TABLE "cut_options" DROP CONSTRAINT "cut_options_created_by_id_fkey", DROP CONSTRAINT "cut_options_updated_by_id_fkey";
--   DROP INDEX "cut_options_code_key";
--   ALTER TABLE "cut_options" DROP COLUMN "code", DROP COLUMN "created_at", DROP COLUMN "created_by_id",
--     DROP COLUMN "updated_at", DROP COLUMN "updated_by_id", ALTER COLUMN "is_active" DROP DEFAULT;
--   DROP FUNCTION next_cut_option_code(); DROP SEQUENCE "cut_option_code_seq";

-- Guard: the table must be empty (checked 2026-12-09), so "code" and "updated_at" can be NOT NULL without a backfill.
DO $$ BEGIN
  IF (SELECT count(*) FROM "cut_options") > 0 THEN RAISE EXCEPTION 'cut_options is not empty; stop and ask'; END IF;
END $$;

CREATE SEQUENCE IF NOT EXISTS "cut_option_code_seq";

-- 0001, 0002, … 9999, 10000 (never truncated).
CREATE OR REPLACE FUNCTION next_cut_option_code() RETURNS text LANGUAGE plpgsql AS $$
DECLARE n bigint := nextval('cut_option_code_seq');
BEGIN RETURN lpad(n::text, greatest(4, length(n::text)), '0'); END $$;

-- AlterTable
ALTER TABLE "cut_options" ADD COLUMN     "code" TEXT NOT NULL DEFAULT next_cut_option_code(),
ADD COLUMN     "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "created_by_id" UUID,
ADD COLUMN     "updated_at" TIMESTAMPTZ NOT NULL,
ADD COLUMN     "updated_by_id" UUID,
ALTER COLUMN "is_active" SET DEFAULT true;

-- CreateTable
CREATE TABLE "cut_option_categories" (
    "cut_option_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,

    CONSTRAINT "cut_option_categories_pkey" PRIMARY KEY ("cut_option_id","category_id")
);

-- CreateIndex
CREATE INDEX "cut_option_categories_category_id_idx" ON "cut_option_categories"("category_id");

-- CreateIndex
CREATE UNIQUE INDEX "cut_options_code_key" ON "cut_options"("code");

-- AddForeignKey
ALTER TABLE "cut_options" ADD CONSTRAINT "cut_options_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cut_options" ADD CONSTRAINT "cut_options_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cut_option_categories" ADD CONSTRAINT "cut_option_categories_cut_option_id_fkey" FOREIGN KEY ("cut_option_id") REFERENCES "cut_options"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cut_option_categories" ADD CONSTRAINT "cut_option_categories_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

