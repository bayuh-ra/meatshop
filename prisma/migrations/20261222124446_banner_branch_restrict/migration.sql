-- DropForeignKey
ALTER TABLE "banners" DROP CONSTRAINT "banners_branch_id_fkey";

-- AddForeignKey
ALTER TABLE "banners" ADD CONSTRAINT "banners_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
