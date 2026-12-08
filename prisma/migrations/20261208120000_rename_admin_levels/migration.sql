-- Rename admin levels: the client's top admin is now "Admin" and LAP IT is now "Super Admin".
-- Order matters: free the name super_admin first so no account ever gains LAP IT powers.
-- Rollback: run the same renames in reverse (super_admin -> platform_admin, then admin -> super_admin).
ALTER TYPE "user_type" RENAME VALUE 'super_admin' TO 'admin';
ALTER TYPE "user_type" RENAME VALUE 'platform_admin' TO 'super_admin';

UPDATE "roles" SET "name" = 'Admin' WHERE "name" = 'Super Admin' AND "scope" = 'all_branches';
UPDATE "roles" SET "name" = 'Super Admin' WHERE "name" = 'Platform Admin' AND "scope" = 'platform';

UPDATE "users" SET "name" = 'Super Admin' WHERE "name" = 'Platform Admin' AND "user_type" = 'super_admin';
