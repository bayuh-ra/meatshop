-- LAP IT suspensions from /platform are locked: only LAP IT can change that account's status.
-- Additive; existing rows get false. Rollback: ALTER TABLE "users" DROP COLUMN "suspended_by_platform";
ALTER TABLE "users" ADD COLUMN "suspended_by_platform" BOOLEAN NOT NULL DEFAULT false;
