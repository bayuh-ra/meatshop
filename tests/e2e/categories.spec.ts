import { expect, test } from "@playwright/test";
import { adminCredentials, loginStaffUi, newUiContext } from "./helpers";

test("categories show an icon picked from the name, and there is no photo upload", async ({ browser }) => {
  test.setTimeout(120_000);
  const { username, password } = adminCredentials();
  const context = await newUiContext(browser);
  const page = await loginStaffUi(context, username, password);
  await page.goto("/internal/catalog/categories");
  const order = page.locator("section").filter({ hasText: "Customer app order" }).getByRole("listitem");
  await expect(order.first()).toBeVisible({ timeout: 40_000 });
  // One icon for each category, and no pictures.
  expect(await order.locator("svg").count()).toBe(await order.count());
  expect(await order.locator("img").count()).toBe(0);

  // The preview follows the name while typing; nothing is saved here.
  await page.getByRole("button", { name: "Add category" }).first().click();
  const form = page.locator("form").filter({ hasText: "Picked from the name" });
  await expect(form.locator("svg.lucide-shopping-basket")).toBeVisible();
  await form.getByLabel("Name").fill("Fresh seafood");
  await expect(form.locator("svg.lucide-fish")).toBeVisible();
  await expect(page.getByText("Cover photo")).toHaveCount(0);
  await expect(page.getByText("Colour")).toHaveCount(0);
  await expect(page.locator("input[type=file]")).toHaveCount(0);
  await page.screenshot({ path: "test-results/categories-icons.png", fullPage: true });

  // A subcategory has no icon in the customer app, so the preview goes away.
  await form.getByLabel("Parent").selectOption({ index: 1 });
  await expect(page.getByText("Picked from the name")).toHaveCount(0);

  await page.goto("/internal/catalog/categories");
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(order.first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: "test-results/categories-icons-phone.png", fullPage: true });
  await context.close();
});
