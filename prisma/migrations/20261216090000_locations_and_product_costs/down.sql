-- Undo of 20261216090000_locations_and_product_costs. Deploy the old code at the same time.
-- Base and cost prices typed since then are lost. Locations are closed first, so the old code never treats one as a store.
UPDATE "branches" SET "status" = 'closed' WHERE "type" = 'storage';
ALTER TABLE "products" DROP COLUMN "cost_price_cents";
ALTER TABLE "products" DROP COLUMN "base_price_cents";
ALTER TABLE "branches" DROP COLUMN "type";
DROP TYPE "branch_type";
