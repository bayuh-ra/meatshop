-- Category colour: fixed list of 7 names -> any #rrggbb picked in the admin colour picker.
-- Existing rows keep their look: each name becomes the hex it was shown as.
-- Rollback (manual; any colour outside the 7 becomes grey):
--   CREATE TYPE "category_color" AS ENUM ('red', 'copper', 'gold', 'plum', 'teal', 'blue', 'grey');
--   ALTER TABLE "categories" DROP CONSTRAINT "categories_color_hex";
--   ALTER TABLE "categories" ALTER COLUMN "color" TYPE "category_color" USING (CASE
--     WHEN "color" IS NULL THEN NULL WHEN "color" = '#c8151d' THEN 'red' WHEN "color" = '#a8612e' THEN 'copper'
--     WHEN "color" = '#e0a33a' THEN 'gold' WHEN "color" = '#8b2f6e' THEN 'plum' WHEN "color" = '#1f6f6a' THEN 'teal'
--     WHEN "color" = '#2c4f9e' THEN 'blue' ELSE 'grey' END)::"category_color";

ALTER TABLE "categories" ALTER COLUMN "color" TYPE VARCHAR(7) USING (CASE "color"::text
  WHEN 'red' THEN '#c8151d'
  WHEN 'copper' THEN '#a8612e'
  WHEN 'gold' THEN '#e0a33a'
  WHEN 'plum' THEN '#8b2f6e'
  WHEN 'teal' THEN '#1f6f6a'
  WHEN 'blue' THEN '#2c4f9e'
  WHEN 'grey' THEN '#6f6764'
END);

ALTER TABLE "categories" ADD CONSTRAINT "categories_color_hex" CHECK ("color" ~ '^#[0-9a-f]{6}$');

DROP TYPE "category_color";
