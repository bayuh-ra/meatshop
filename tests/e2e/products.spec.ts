import { readFileSync } from "node:fs";
import pg from "pg";
import { expect, test, type APIRequestContext } from "@playwright/test";
import {
  adminCredentials, createStaff, findTestBranchIds, loginApi, loginStaffUi, newApi, newUiContext, roleIdByName, signedInAdminApi,
} from "./helpers";

// iBS import, Add product and the Products screen. Run with `pnpm test:e2e:testdb` against the test-branch server (port 3101).
// Imports tests/fixtures/ibs-items.tsv; its products and the categories this run created are removed from the test database before and after.

const FIXTURE = readFileSync("tests/fixtures/ibs-items.tsv");
/** The item added with the Add product form. */
const ADDED_NAME = "PORK BELLY E2E";
/** A supplier for the receivings this suite posts (every delivery needs one). */
const SUPPLIER = "E2E Products Supplier";
const CODES = FIXTURE.toString("latin1").split(/\r?\n/).slice(1).map((l) => l.split("\t")[1]).filter(Boolean);
const SHOP = ["Beef", "Pork", "Chicken", "Processed", "Rice", "Pet food"];

let admin: APIRequestContext;
let branchA: string;
let branchB: string;
let supplierId: string;
const createdUserIds: string[] = [];
/** Shop categories that were there before this run; the others are removed afterwards. */
let shopBefore: string[] = [];

/** Removes the fixture's products and, at the end, the shop categories this run created. Test database only. */
async function wipeFixture(categories = false) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Run the e2e tests with `pnpm test:e2e:testdb`.");
  if (url.includes("ep-misty-credit-biqqi1z6")) throw new Error("Refusing to change the production database.");
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    const ids = (await c.query("select id from products where sku = any($1) or pos_name = $2", [CODES, ADDED_NAME])).rows.map((r) => r.id);
    const bp = (await c.query("select id from branch_products where product_id = any($1)", [ids])).rows.map((r) => r.id);
    const rcv = (await c.query("select distinct receiving_id id from receiving_lines where branch_product_id = any($1)", [bp])).rows.map((r) => r.id);
    for (const t of ["inventory_movements", "inventory_batches", "receiving_lines"]) await c.query(`delete from ${t} where branch_product_id = any($1)`, [bp]);
    await c.query("delete from receivings where id = any($1)", [rcv]);
    await c.query("delete from audit_logs where entity = 'branch_product' and entity_id = any($1)", [bp]);
    for (const t of ["branch_products", "product_categories", "product_cut_options", "product_images"]) {
      await c.query(`delete from ${t} where product_id = any($1)`, [ids]);
    }
    await c.query("delete from products where id = any($1)", [ids]);
    await c.query("delete from suppliers where name = $1", [SUPPLIER]);
    if (categories) {
      await c.query(
        "delete from categories c where c.name = any($1) and c.parent_id is null and not exists (select 1 from product_categories p where p.category_id = c.id)",
        [SHOP.filter((n) => !shopBefore.includes(n.toLowerCase()))],
      );
    }
  } finally {
    await c.end();
  }
}

async function product(sku: string) {
  const { products } = (await (await admin.get("/api/admin/products")).json()) as { products: { id: string; sku: string; isActive: boolean; branches: { branchId: string; isAvailable: boolean; priceCents: number }[] }[] };
  const p = products.find((x) => x.sku === sku);
  expect(p, sku).toBeTruthy();
  return p!;
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  adminCredentials();
  admin = await signedInAdminApi();
  await wipeFixture();
  const { categories } = (await (await admin.get("/api/admin/categories")).json()) as { categories: { name: string; parentId: string | null }[] };
  shopBefore = categories.filter((c) => !c.parentId).map((c) => c.name.toLowerCase());
  ({ a: branchA, b: branchB } = await findTestBranchIds(browser));
  const sres = await admin.post("/api/admin/suppliers", { data: { name: SUPPLIER } });
  expect(sres.status(), await sres.text()).toBe(201);
  supplierId = (await sres.json()).id as string;
});

test.afterAll(async () => {
  await wipeFixture(true);
  for (const id of createdUserIds) await admin.delete(`/api/admin/users/${id}`);
  await admin.dispose();
});

test("admin checks the products by category, edits and imports", async ({ browser }) => {
  test.setTimeout(120_000);
  const { username, password } = adminCredentials();
  const context = await newUiContext(browser);
  const page = await loginStaffUi(context, username, password);
  await page.goto("/internal/catalog/products");
  await page.getByRole("link", { name: "Import from iBS" }).first().click();
  await expect(page).toHaveURL(/\/internal\/catalog\/import$/);

  // Break one unit in the file, so there is a warning that must be fixed (PUOM_ID is the column after Incentive).
  const head = FIXTURE.toString("latin1").split(/\r?\n/)[0].split("\t");
  const uom = head.indexOf("PUOM_ID");
  const broken = Buffer.from(
    FIXTURE.toString("latin1").split("\n").map((l) => {
      const cols = l.split("\t");
      if (cols[1] === "Item-00086") cols[uom] = "Box";
      return cols.join("\t");
    }).join("\n"),
    "latin1",
  );
  await page.getByLabel("iBS export file").setInputFiles({ name: "items.tsv", mimeType: "text/tab-separated-values", buffer: broken });

  // Warnings are open at the top; categories show their number of items and start closed.
  await expect(page.getByRole("button", { name: /Needs checking.*items/ })).toHaveAttribute("aria-expanded", "true");
  const importButton = page.getByRole("button", { name: /^Import \d+ products?$/ });
  await expect(importButton).toBeDisabled();
  const lamas = page.getByRole("listitem", { name: "LAMAS" });
  await expect(lamas.getByText("₱1 or less: imported as inactive")).toBeVisible();
  const chicken = page.getByRole("listitem", { name: "MARINATED CHICKEN" });
  await expect(chicken.getByRole("alert")).toHaveText("Pick a UOM");
  await page.screenshot({ path: "test-results/import-needs-checking.png", fullPage: true });
  await chicken.getByLabel("UOM").selectOption("piece");
  await expect(chicken.getByText("Fixed")).toBeVisible();
  await expect(importButton).toBeEnabled();

  const pork = page.getByRole("button", { name: /^Pork 1 item$/ });
  await expect(pork).toHaveAttribute("aria-expanded", "false");
  await pork.click();
  const ribs = page.getByRole("listitem", { name: "RIBS PORK" });
  await expect(ribs.getByLabel("Price (₱)")).toHaveValue("290.00");
  await expect(ribs.getByLabel("UOM")).toHaveValue("kg");

  // A price that is wrong blocks the import and is counted on the category.
  await ribs.getByLabel("Price (₱)").fill("abc");
  await expect(ribs.getByRole("alert")).toHaveText("Price is not a number");
  await expect(page.getByRole("button", { name: /^Pork 1 to fix 1 item$/ })).toBeVisible();
  await expect(importButton).toBeDisabled();
  await ribs.getByLabel("Price (₱)").fill("310");
  await ribs.getByLabel("Product name").fill("Pork Ribs E2E");

  // Changing the category moves the product and both counts.
  await page.getByRole("button", { name: /^Rice 1 item$/ }).click();
  const rice = page.getByRole("listitem", { name: "DD 10KG" });
  await rice.getByLabel("Category").selectOption({ label: "Processed" });
  await expect(page.getByRole("button", { name: /^Rice/ })).toHaveCount(0);
  await page.getByRole("button", { name: /^Processed/ }).click();
  await rice.getByLabel("Category").selectOption({ label: "Rice" });
  await expect(page.getByRole("button", { name: /^Rice 1 item$/ })).toBeVisible();
  await page.screenshot({ path: "test-results/import-categories.png", fullPage: true });
  // Leaving with changes asks first, in the app's own dialog: browser Back, Log out, a link. Saying Stay keeps the changes.
  const askLeave = page.getByRole("dialog", { name: "Leave without saving?" });
  const stay = async () => { await expect(askLeave).toBeVisible(); await askLeave.getByRole("button", { name: "Stay" }).click(); await expect(askLeave).toHaveCount(0); };
  await page.evaluate(() => window.history.back());
  await stay();
  await page.getByRole("button", { name: "User menu" }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await stay();
  await page.getByRole("link", { name: "Categories" }).first().click();
  await stay();
  await expect(page).toHaveURL(/\/internal\/catalog\/import$/);
  await expect(ribs.getByLabel("Product name")).toHaveValue("Pork Ribs E2E");

  await page.setViewportSize({ width: 375, height: 812 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: "test-results/import-mobile.png", fullPage: true });
  await page.setViewportSize({ width: 1280, height: 720 });

  await importButton.click();
  await expect(page.getByRole("heading", { name: "Import finished" })).toBeVisible();
  await expect(page.getByText(`${CODES.length} products added`)).toBeVisible();
  const change = page.getByRole("heading", { name: "Also change these in iBS" }).locator("..");
  await expect(change.getByRole("listitem")).toHaveCount(2);
  await expect(change).toContainText("Item-00143 · RIBS PORK: ₱310.00 per Kilo");
  await page.screenshot({ path: "test-results/import-finished.png", fullPage: true });

  expect((await product("Item-00143")).branches.every((b) => b.priceCents === 31000 && !b.isAvailable)).toBe(true);

  // The same file again has nothing new.
  await page.getByLabel("iBS export file").setInputFiles({ name: "items.tsv", mimeType: "text/tab-separated-values", buffer: FIXTURE });
  await expect(page.getByText("Nothing new to import.")).toBeVisible();
  await context.close();
});

test("admin adds a product, and switches an inactive one on", async ({ browser }) => {
  test.setTimeout(120_000);
  const { username, password } = adminCredentials();
  const context = await newUiContext(browser);
  const page = await loginStaffUi(context, username, password);
  await page.goto("/internal/catalog/products");

  await page.getByRole("button", { name: "Add product" }).click();
  const form = page.getByRole("form", { name: "Add product" });
  // The code is filled in: the lowest missing number, counting from the lowest code in use.
  const { products: before } = (await (await admin.get("/api/admin/products")).json()) as { products: { sku: string }[] };
  const used = before.map((p) => /^item-(\d+)$/i.exec(p.sku)?.[1]).filter(Boolean).map(Number).sort((a, b) => a - b);
  const free = used.find((n) => !used.includes(n + 1))! + 1;
  const code = `Item-${String(free).padStart(5, "0")}`;
  const popup = page.getByRole("dialog", { name: "Add product" });
  await expect(popup).toContainText(`Item code: ${code}`);
  await form.getByLabel("Receipt name").fill(ADDED_NAME);
  await form.getByLabel("Display name").fill("Pork Belly E2E");
  // Weights are only for per-kilo products; a pack has its size instead.
  await expect(form.getByRole("group", { name: "Weight choices" })).toBeVisible();
  await form.getByRole("radio", { name: "Per pack" }).check();
  await expect(form.getByRole("group", { name: "Weight choices" })).toHaveCount(0);
  await form.getByLabel("Pack size or range").fill("500g–550g");
  await page.screenshot({ path: "test-results/product-add-pack.png", fullPage: true });
  await form.getByRole("radio", { name: "Per kilo" }).check();
  await form.getByRole("checkbox", { name: "500 g", exact: true }).check();
  await form.getByRole("checkbox", { name: "1 kg", exact: true }).check();
  await form.getByLabel("Minimum weight (g)").fill("500");
  await form.getByLabel("Est. weight per piece (g)").fill("1200");
  await form.getByLabel("Base price").fill("380");
  await form.getByLabel("Cost price").fill("300");
  await expect(form.getByText("Margin: 21.1%")).toBeVisible();
  await form.getByLabel("Tax").selectOption("VE");
  await form.getByLabel(/^Restock level at/).first().fill("2.5");
  await form.getByRole("button", { name: "Add product" }).click();
  await expect(form.getByText("Pick a category", { exact: true }).last()).toBeVisible();
  await form.getByLabel("Category", { exact: true }).selectOption({ label: "Pork" });
  await expect(form.getByRole("alert")).toHaveCount(0);
  await page.screenshot({ path: "test-results/product-add.png", fullPage: true });
  await form.getByRole("button", { name: "Add product" }).click();
  const card = page.getByRole("region", { name: "Now type this into iBS" });
  await expect(card).toContainText(code);
  await expect(card).toContainText("₱380.00");
  await page.screenshot({ path: "test-results/product-add-card.png", fullPage: true });
  expect((await product(code)).branches.every((b) => b.priceCents === 38000 && !b.isAvailable)).toBe(true);

  // The next one gets the next free code.
  await card.getByRole("button", { name: "Add another" }).click();
  await expect(popup).toContainText("Item code: ");
  await expect(popup).not.toContainText(code);

  // Its Details show what was typed, and a new base price moves the branches that use it.
  const addedId = (await product(code)).id;
  await page.goto(`/internal/catalog/products/${addedId}`);
  const belly = page.getByRole("form", { name: "Edit Pork Belly E2E" });
  await expect(belly.getByLabel("Tax")).toHaveValue("VE");
  await expect(belly.getByLabel("Size")).toHaveValue(""); // the pack size typed before switching to per kilo is gone
  await expect(belly.getByRole("checkbox", { name: "1 kg", exact: true })).toBeChecked();
  await expect(belly.getByLabel(/^Restock level at/).first()).toHaveValue("2.5");
  await expect(belly.getByLabel(/^Price at/).first()).toHaveValue("");
  await expect(page.getByLabel("Record")).toContainText(/Date created.*Created by.*Date modified.*Modified by/);
  await page.screenshot({ path: "test-results/product-details-new.png", fullPage: true });
  await belly.getByLabel("Base price").fill("400");
  await expect(belly.getByText("Margin: 25.0%")).toBeVisible();
  await belly.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Pork Belly E2E saved")).toBeVisible({ timeout: 40_000 });
  expect((await product(code)).branches.every((b) => b.priceCents === 40000)).toBe(true);
  // A second save from the same form starts from the new price.
  await belly.getByLabel(/^Price at/).first().fill("410");
  await belly.getByRole("button", { name: "Save" }).click();
  await expect.poll(async () => (await product(code)).branches.some((b) => b.priceCents === 41000)).toBe(true);
  await page.setViewportSize({ width: 375, height: 812 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: "test-results/product-details-mobile.png", fullPage: true });
  await page.setViewportSize({ width: 1280, height: 720 });

  // Deleting it frees its code; one with a delivery is refused.
  await page.getByRole("button", { name: "Delete product" }).click();
  const ask = page.getByRole("dialog", { name: "Delete Pork Belly E2E?" });
  await page.screenshot({ path: "test-results/product-delete-ask.png" });
  await ask.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page).toHaveURL(/\/catalog\/products(\?.*)?$/);
  await expect(page.getByRole("button", { name: "Add product" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Pork Belly E2E" })).toHaveCount(0);
  await page.getByRole("button", { name: "Add product" }).click();
  await expect(popup).toContainText(`Item code: ${code}`);
  await page.getByRole("button", { name: "Cancel" }).click();

  // LAMAS came in inactive at ₱1: refused online while inactive, and refused again at ₱1 once active.
  const online = async () => admin.patch(`/api/admin/products/${(await product("Item-00017")).id}/branches/${branchA}`, { data: { online: true } });
  expect((await (await online()).json()).message).toBe("This product is inactive");
  const list = page.getByRole("region", { name: "Products" });
  await page.getByLabel("Search products").fill("lamas");
  await list.getByRole("link", { name: "Lamas", exact: true }).click();
  await expect(page).toHaveURL(/\/catalog\/products\/[0-9a-f-]{36}$/, { timeout: 40_000 }); // first open compiles the page
  const edit = page.getByRole("form", { name: "Edit Lamas" });
  await edit.getByRole("switch", { name: "Active" }).check();
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Lamas saved")).toBeVisible({ timeout: 40_000 }); // first save compiles the route
  const res = await online();
  expect(res.status()).toBe(409);
  expect((await res.json()).message).toBe("Set a real price in Price Lists first");
  await page.screenshot({ path: "test-results/product-edit.png", fullPage: true });

  // An old form must not undo someone else's change: the admin switches GROCERY on while its form is open here.
  // Back keeps the search.
  await page.getByRole("link", { name: "Back to products" }).click();
  await expect(page.getByLabel("Search products")).toHaveValue("lamas");
  await page.getByLabel("Search products").fill("");
  await list.getByRole("link", { name: "Grocery", exact: true }).click();
  const grocery = page.getByRole("form", { name: "Edit Grocery" });
  const groceryId = (await product("Item-00018")).id;
  expect((await admin.patch(`/api/admin/products/${groceryId}`, { data: { isActive: true } })).status()).toBe(200);
  await grocery.getByLabel("Description").fill("Only the description");
  // Another tab keeps what was typed; leaving the page asks first.
  await page.getByRole("tab", { name: "Price movement" }).click();
  await page.getByRole("tab", { name: "Details" }).click();
  await expect(grocery.getByLabel("Description")).toHaveValue("Only the description");
  await page.getByRole("link", { name: "Back to products" }).click();
  const askLeave2 = page.getByRole("dialog", { name: "Leave without saving?" });
  await expect(askLeave2).toBeVisible();
  await askLeave2.getByRole("button", { name: "Stay" }).click();
  await expect(askLeave2).toHaveCount(0);
  await expect(grocery.getByLabel("Description")).toHaveValue("Only the description");
  await grocery.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Grocery saved")).toBeVisible();
  expect((await product("Item-00018")).isActive).toBe(true);

  // Choosing Leave in the dialog actually navigates away, dropping the unsaved edit.
  await grocery.getByLabel("Description").fill("edited again, will be dropped");
  await page.getByRole("link", { name: "Back to products" }).click();
  await expect(askLeave2).toBeVisible();
  await askLeave2.getByRole("button", { name: "Leave" }).click();
  await expect(page).toHaveURL(/\/catalog\/products(\?.*)?$/);

  // A normal product goes online, and switching Active off takes it offline again.
  await list.getByRole("link", { name: "Pork Ribs E2E" }).click();
  const ribs = page.getByRole("form", { name: "Edit Pork Ribs E2E" });
  const branchSwitch = ribs.getByRole("switch", { name: /online at/ }).first();
  const saved = page.waitForResponse((r) => r.request().method() === "PATCH" && r.url().includes("/branches/"));
  await branchSwitch.check();
  expect((await saved).status()).toBe(200);
  await expect(branchSwitch).toBeChecked();
  await ribs.getByRole("switch", { name: "Active" }).uncheck();
  await ribs.getByRole("button", { name: "Save" }).click();
  await expect(branchSwitch).not.toBeChecked();
  await ribs.getByRole("switch", { name: "Active" }).check();
  await ribs.getByRole("button", { name: "Save" }).click();
  await expect.poll(async () => (await admin.patch(`/api/admin/products/${(await product("Item-00143")).id}/branches/${branchA}`, { data: { online: true } })).status()).toBe(200);
  expect((await admin.patch(`/api/admin/products/${(await product("Item-00143")).id}/branches/${branchA}`, { data: { online: false } })).status()).toBe(200);
  await context.close();
});

test("the list shows one branch: cards, categories, prices and show/hide for many", async ({ browser }) => {
  test.setTimeout(150_000);
  const { username, password } = adminCredentials();
  const context = await newUiContext(browser);
  const page = await loginStaffUi(context, username, password);
  await page.goto("/internal/catalog/products");
  const list = page.getByRole("region", { name: "Products" });
  await page.getByLabel("Branch", { exact: true }).selectOption(branchA);
  await expect(page).toHaveURL(new RegExp(`branch=${branchA}`));
  const ribsRow = list.getByRole("listitem").filter({ hasText: "Item-00143" });
  await expect(ribsRow).toBeVisible();
  await page.screenshot({ path: "test-results/products-new.png", fullPage: true });

  // A card and a category filter the list, and the address keeps both.
  const hidden = page.getByRole("button", { name: /Hidden from app/ }).first();
  await hidden.click();
  await expect(hidden).toHaveAttribute("aria-pressed", "true");
  const categories = page.getByRole("navigation", { name: "Categories" });
  await categories.getByRole("button", { name: /^Pork/ }).click();
  await expect(list.getByText("1 product", { exact: true })).toBeVisible();
  await page.reload();
  await expect(list.getByText("1 product", { exact: true })).toBeVisible();
  await expect(hidden).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Clear Hidden from app" }).click();

  // The pencil changes the price at this branch only.
  await ribsRow.getByRole("button", { name: "Edit price of Pork Ribs E2E" }).click();
  const price = page.getByRole("dialog", { name: "Prices: Pork Ribs E2E" });
  await price.getByLabel("Price at E2E Branch A").fill("315");
  await price.getByRole("button", { name: "Save prices" }).click();
  await expect(price).toHaveCount(0, { timeout: 40_000 });
  await expect(ribsRow).toContainText("₱315.00");
  const prices = (await product("Item-00143")).branches;
  expect([prices.find((b) => b.branchId === branchA)!.priceCents, prices.find((b) => b.branchId === branchB)!.priceCents]).toEqual([31500, 31000]);

  // Everything shown at once: the ones that can't be sold (₱1) are named, the others go online at this branch only.
  await categories.getByRole("button", { name: /^All products/ }).click();
  await list.getByLabel("Select shown").click();
  await page.screenshot({ path: "test-results/products-selected.png" });
  await list.getByRole("button", { name: "Show in app" }).click();
  await expect(page.getByText(/can't be shown yet/)).toBeVisible({ timeout: 40_000 });
  await expect(ribsRow.getByRole("switch")).toBeChecked();
  const after = await product("Item-00143");
  expect(after.branches.filter((b) => b.isAvailable).map((b) => b.branchId)).toEqual([branchA]);
  expect((await product("Item-00017")).branches.some((b) => b.isAvailable)).toBe(false);

  // Making one inactive asks first and hides it.
  await ribsRow.getByRole("button", { name: "More actions for Pork Ribs E2E" }).click();
  await page.screenshot({ path: "test-results/products-menu.png" });
  await page.getByRole("menuitem", { name: "Make inactive" }).click();
  await page.getByRole("dialog", { name: "Make Pork Ribs E2E inactive?" }).getByRole("button", { name: "Make inactive" }).click();
  await expect(ribsRow).toContainText("Inactive", { timeout: 40_000 });
  await expect(ribsRow.getByRole("switch")).not.toBeChecked();
  await ribsRow.getByRole("button", { name: "More actions for Pork Ribs E2E" }).click();
  await page.getByRole("menuitem", { name: "Make active" }).click();
  await expect.poll(async () => (await product("Item-00143")).isActive).toBe(true);
  await list.getByLabel("Select shown").click();
  await list.getByRole("button", { name: "Hide from app" }).click();
  await expect.poll(async () => (await product("Item-00086")).branches.some((b) => b.isAvailable)).toBe(false);

  // Add product is a pop-up: a click beside it keeps it open, and closing a half-typed one asks first — in the app's own dialog, not the browser's.
  await page.getByRole("button", { name: "Add product" }).click();
  const add = page.getByRole("dialog", { name: "Add product" });
  await add.getByLabel("Receipt name").fill("HALF TYPED");
  await page.mouse.click(5, 400);
  await expect(add).toBeVisible();
  await page.keyboard.press("Escape");
  const askClose = page.getByRole("dialog", { name: "Close without saving?" });
  await expect(askClose).toBeVisible();
  await askClose.getByRole("button", { name: "Keep editing" }).click();
  await expect(askClose).toHaveCount(0);
  await expect(add.getByLabel("Receipt name")).toHaveValue("HALF TYPED");
  await page.screenshot({ path: "test-results/products-add-popup.png" });

  await page.setViewportSize({ width: 375, height: 812 });
  await expect(add.getByRole("button", { name: "Add product" })).toBeInViewport();
  expect(await add.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  await page.screenshot({ path: "test-results/products-add-popup-phone.png" });
  await add.getByRole("button", { name: "Cancel" }).click();
  await askClose.getByRole("button", { name: "Discard" }).click();
  await expect(add).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: "test-results/products-phone.png", fullPage: true });
  await page.setViewportSize({ width: 820, height: 1100 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: "test-results/products-tablet.png" });
  await context.close();
});

test("Add product fits one screen on a tablet, laptop and computer", async ({ browser }) => {
  test.setTimeout(120_000);
  const { username, password } = adminCredentials();
  const context = await newUiContext(browser);
  const page = await loginStaffUi(context, username, password);
  await page.goto("/internal/catalog/products");
  await page.getByRole("button", { name: "Add product" }).click();
  const add = page.getByRole("dialog", { name: "Add product" });
  await expect(add.getByRole("checkbox", { name: "500 g", exact: true })).toBeVisible();
  for (const [width, height] of [[1920, 950], [1366, 633], [1280, 650], [1024, 768], [768, 1024]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(400); // the pop-up glides to its new size
    for (const unit of ["Per pack", "Per kilo"]) {
      await add.getByRole("radio", { name: unit }).check();
      const size = await add.evaluate((e) => ({ over: e.scrollHeight - e.clientHeight, wide: e.scrollWidth - e.clientWidth, top: e.getBoundingClientRect().top, left: e.getBoundingClientRect().left }));
      expect.soft(size.over, `${width}x${height} ${unit}: pixels to scroll`).toBeLessThanOrEqual(0);
      expect.soft(size.wide, `${width}x${height} ${unit}: pixels sideways`).toBeLessThanOrEqual(0);
      expect.soft(Math.min(size.top, size.left), `${width}x${height} ${unit}: edge of the screen`).toBeGreaterThanOrEqual(8);
    }
    for (const label of ["Receipt name", "Base price", "Barcode", "Description"]) await expect.soft(add.getByLabel(label)).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: `test-results/add-fit-${width}.png` });
  }
  await context.close();
});

test("a product's page shows its stock, cost, price and supplier history", async ({ browser }) => {
  test.setTimeout(120_000);
  const ribs = await product("Item-00143");
  const { rows } = (await (await admin.get(`/api/admin/inventory/levels?branchId=${branchA}`)).json()) as { rows: { productId: string; branchProductId: string }[] };
  const branchProductId = rows.find((l) => l.productId === ribs.id)!.branchProductId;
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
  const receive = async (daysAgo: number, unitCost: string) => {
    const res = await admin.post("/api/admin/inventory/receivings", {
      data: { branchId: branchA, supplierId, receiptNo: `E2E-${daysAgo}`, receivedAt: day(-daysAgo), lines: [{ branchProductId, quantity: "10", unitCost, expiryDate: day(20).slice(0, 10) }] },
    });
    expect(res.status(), await res.text()).toBe(201);
  };
  await receive(3, "240");
  await receive(2, "240");
  await receive(1, "255.50");

  const { username, password } = adminCredentials();
  const context = await newUiContext(browser);
  const page = await loginStaffUi(context, username, password);
  await page.goto(`/internal/catalog/products/${ribs.id}`);
  await expect(page.getByRole("heading", { name: "Pork Ribs E2E", level: 1 })).toBeVisible();
  await expect(page.getByText("30 kg", { exact: true })).toBeVisible();
  await expect(page.getByText("₱255.50 per kg")).toBeVisible();

  await page.getByRole("tab", { name: "Inventory movement" }).click();
  await expect(page.getByRole("tabpanel").getByRole("row")).toHaveCount(4); // heading + 3 deliveries
  await expect(page.getByRole("tabpanel").getByRole("cell", { name: "+10 kg" })).toHaveCount(3);
  await page.screenshot({ path: "test-results/product-movement.png", fullPage: true });

  await page.getByRole("tab", { name: "Cost movement" }).click();
  await expect(page.getByRole("tabpanel").getByRole("row")).toHaveCount(3); // the unchanged delivery is not a cost change
  await expect(page.getByRole("tabpanel").getByRole("row").nth(1)).toContainText("₱240.00₱255.50+₱15.50");
  await page.screenshot({ path: "test-results/product-cost.png", fullPage: true });

  await page.getByRole("tab", { name: "Price movement" }).click();
  await expect(page.getByRole("tabpanel").getByText("First price").first()).toBeVisible();
  await page.screenshot({ path: "test-results/product-price.png", fullPage: true });

  await page.getByRole("tab", { name: "Suppliers" }).click();
  await expect(page.getByRole("tabpanel").getByRole("row").nth(1)).toContainText("₱255.50330 kg"); // last cost, 3 deliveries, 30 kg
  await page.screenshot({ path: "test-results/product-suppliers.png", fullPage: true });

  // The address keeps the tab.
  await page.reload();
  await expect(page.getByRole("tab", { name: "Suppliers" })).toHaveAttribute("aria-selected", "true");
  await page.setViewportSize({ width: 375, height: 812 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.reload();
  await expect(page.getByRole("tab", { name: "Suppliers" })).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: "test-results/product-mobile.png" });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByRole("tab", { name: "Details" }).click();
  await page.screenshot({ path: "test-results/product-details.png" });
  await page.getByRole("button", { name: "Delete product" }).click();
  const ask = page.getByRole("dialog", { name: "Delete Pork Ribs E2E?" });
  await ask.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(ask.getByRole("alert")).toHaveText("Pork Ribs E2E has 3 deliveries and 3 stock movements, so it can't be deleted. Switch it to Inactive instead.");
  await page.screenshot({ path: "test-results/product-delete-refused.png" });
  await ask.getByRole("button", { name: "Close" }).first().click();
  await page.getByRole("link", { name: "Back to products" }).click();
  await expect(page.getByRole("button", { name: "Add product" })).toBeVisible();
  await page.screenshot({ path: "test-results/product-list.png" });
  await context.close();
});

test("branch manager sees the list, switches only their own branch", async ({ browser }) => {
  const manager = await createStaff(admin, { roleId: await roleIdByName(admin, "Branch Manager"), branchId: branchA, label: "prodmgr" });
  createdUserIds.push(manager.id);
  const ribs = await product("Item-00143");

  const api = await newApi();
  await loginApi(api, manager.username, manager.password);
  expect((await api.patch(`/api/admin/products/${ribs.id}/branches/${branchB}`, { data: { online: true } })).status()).toBe(403);
  expect((await api.patch(`/api/admin/products/${ribs.id}`, { data: { name: "Hacked" } })).status()).toBe(403);
  expect((await api.post("/api/admin/products", { data: { sku: "X" } })).status()).toBe(403);
  expect((await api.post("/api/admin/products/import/preview", { multipart: { file: { name: "x.tsv", mimeType: "text/plain", buffer: FIXTURE } } })).status()).toBe(403);
  await api.dispose();

  const context = await newUiContext(browser);
  const page = await loginStaffUi(context, manager.username, manager.password);
  await page.goto("/internal/catalog/products");
  await expect(page.getByRole("heading", { name: "Products", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Import from iBS" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add product" })).toHaveCount(0);

  const row = page.getByRole("listitem").filter({ hasText: "Item-00143" });
  await expect(row.getByRole("switch")).toHaveCount(1); // own branch only
  await row.getByRole("switch").check();
  await expect(row.getByRole("switch")).toBeChecked();

  // Their product page has the history, but no edit form.
  await row.getByRole("link", { name: "Pork Ribs E2E" }).click();
  await expect(page.getByRole("tab", { name: "Price movement" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Details" })).toHaveCount(0);
  await context.close();
});
