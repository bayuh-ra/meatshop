import pg from "pg";
import { expect, test } from "@playwright/test";
import { adminCredentials, loginStaffUi, newUiContext } from "./helpers";

// Add location on the Branches page, then use it in Inventory. Run with `pnpm test:e2e:testdb`.
const NAME = `E2E warehouse ${Date.now()}`;

test.afterAll(async () => {
  const url = process.env.DATABASE_URL;
  if (!url || url.includes("ep-misty-credit-biqqi1z6")) throw new Error("Run the e2e tests with `pnpm test:e2e:testdb`.");
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    await c.query("delete from branch_products where branch_id in (select id from branches where name like $1 and type = 'storage')", [`${NAME}%`]);
    await c.query("delete from branches where name like $1 and type = 'storage'", [`${NAME}%`]);
  } finally {
    await c.end();
  }
});

test("a location is added with a name and can be picked for transfers", async ({ browser }) => {
  test.setTimeout(150_000);
  const { username, password } = adminCredentials();
  const context = await newUiContext(browser);
  const page = await loginStaffUi(context, username, password);
  await page.goto("/internal/admin/branches");
  await page.getByRole("button", { name: "Add location" }).click();
  const add = page.getByRole("dialog", { name: "Add location" });
  await add.getByLabel("Location name").fill(NAME);
  await page.screenshot({ path: "test-results/location-add.png" });
  await add.getByRole("button", { name: "Add location" }).click();
  const row = page.getByRole("row", { name: new RegExp(NAME) });
  await expect(row).toContainText("Location", { timeout: 40_000 });
  await page.screenshot({ path: "test-results/location-list.png", fullPage: true });

  await row.getByRole("button", { name: `Edit ${NAME}` }).click();
  const edit = page.getByRole("dialog", { name: `Edit ${NAME}` });
  await edit.getByLabel("Location name").fill(`${NAME} 2`);
  await edit.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("row", { name: new RegExp(`${NAME} 2`) })).toBeVisible({ timeout: 40_000 });

  await page.goto("/internal/inventory?tab=transfers");
  await page.getByLabel("Branch", { exact: true }).selectOption({ index: 1 });
  await page.waitForURL(/branch=/);
  await page.getByRole("link", { name: "Send stock" }).click();
  const form = page.getByRole("form", { name: "Send stock" });
  await expect(form.getByLabel("Send to").getByRole("option", { name: `${NAME} 2` })).toBeAttached();
  await page.screenshot({ path: "test-results/location-transfer.png" });
  await context.close();
});
