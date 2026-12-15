-- Locations that only hold stock, and a base and cost price per product. Only adds; no existing row changes meaning.
CREATE TYPE "branch_type" AS ENUM ('store', 'storage');
ALTER TABLE "branches" ADD COLUMN "type" "branch_type" NOT NULL DEFAULT 'store';

ALTER TABLE "products" ADD COLUMN "base_price_cents" INTEGER;
ALTER TABLE "products" ADD COLUMN "cost_price_cents" INTEGER;
