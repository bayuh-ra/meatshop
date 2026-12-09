-- Username login (staff and customers). Email stays for verification and password reset.
-- Nullable: accounts made before usernames have none until one is set; they cannot log in until then.
-- Rollback (manual):
--   ALTER TABLE "users" DROP CONSTRAINT "users_username_format";
--   DROP INDEX "users_username_key";
--   ALTER TABLE "users" DROP COLUMN "username";

ALTER TABLE "users" ADD COLUMN "username" TEXT;

-- One account per username. The app stores usernames lowercase, so this also blocks "Juan" vs "juan".
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- Same format as schema/auth.ts usernameSchema: starts with a letter, then a-z 0-9 . _, 4–20 characters.
ALTER TABLE "users" ADD CONSTRAINT "users_username_format"
  CHECK ("username" IS NULL OR "username" ~ '^[a-z][a-z0-9._]{3,19}$');
