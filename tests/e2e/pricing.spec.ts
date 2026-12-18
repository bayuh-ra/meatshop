import pg from "pg";
import { expect, test } from "@playwright/test";
import { STAMP, adminCredentials, loginStaffUi, newUiContext } from "./helpers";

// Price Lists: an admin edits one price, sees it in Changed prices, then raises a category by 10%.
// Run against the test-branch server (E2E_BASE_URL=http://localhost:3101 with scripts/with-test-db.mjs).
// The fixture category and products (tagged with this run's STAMP) are made in the test database and removed afterwards.

const CATEGORY = `E2E Price ${STAMP}`;
const P1 = { sku: `E2EPR${STAMP}1`, name: `E2E Price Belly ${STAMP}`, cents: 10000 };
const P2 = { sku: `E2EPR${STAMP}2`, name: `E2E Price Ribs ${STAMP}`, cents: 25000 };

async function db<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Run the e2e tests with `pnpm test:e2e:testdb`.");
  if (url.includes("ep-misty-credit-biqqi1z6")) throw new Error("Refusing to change the production database.");
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}

async function wipeFixture() {
  await db(async (c) => {
    const ids = (await c.query("select id from products where sku = any($1)", [[P1.sku, P2.sku]])).rows.map((r) => r.id);
    const bp = (await c.query("select id from branch_products where product_id = any($1)", [ids])).rows.map((r) => r.id);
    await c.query("delete from audit_logs where entity = 'branch_product' and entity_id = any($1)", [bp]);
    for (const t of ["branch_products", "product_categories"]) await c.query(`delete from ${t} where product_id = any($1)`, [ids]);
    await c.query("delete from products where id = any($1)", [ids]);
    await c.query("delete from categories where name = $1", [CATEGORY]);
  });
}

async function makeFixture() {
  await db(async (c) => {
    const branches = (await c.query("select id from branches where name = any($1)", [["E2E Branch A", "E2E Branch B"]])).rows.map((r) => r.id);
    expect(branches, "E2E Branch A and B (run e2e:setup once)").toHaveLength(2);
    const cat = (
      await c.query("insert into categories (id, name, slug, sort_order, color, updated_at) values (gen_random_uuid(), $1, $2, 9000, '#e10600', now()) returning id", [
        CATEGORY,
        `e2e-price-${STAMP}`,
      ])
    ).rows[0].id;
    for (const p of [P1, P2]) {
      const id = (
        await c.query(
          `insert into products (id, sku, name, pos_name, unit, sold_by_weight, weight_choices_g, storage, special_discount_eligible, is_active, updated_at)
           values (gen_random_uuid(), $1, $2, $2, 'kg', true, '{}', 'fresh', false, true, now()) returning id`,
          [p.sku, p.name],
        )
      ).rows[0].id;
      await c.query("insert into product_categories (product_id, category_id) values ($1, $2)", [id, cat]);
      for (const b of branches) {
        await c.query(
          "insert into branch_products (id, product_id, branch_id, price_cents, is_available, reorder_point, updated_at) values (gen_random_uuid(), $1, $2, $3, false, 0, now())",
          [id, b, p.cents],
        );
      }
    }
  });
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  adminCredentials();
  await wipeFixture();
  await makeFixture();
});

test.afterAll(async () => {
  await wipeFixture();
});

test("admin edits one price and sees it in Changed prices", async ({ browser }) => {
  test.setTimeout(120_000);
  const { username, password } = adminCredentials();
  const context = await newUiContext(browser);
  const page = await loginStaffUi(context, username, password);

  await page.goto("/internal/catalog/pricing");
  await expect(page.getByRole("heading", { name: "Price Lists", exact: true })).toBeVisible();
  await page.getByLabel("Search products").fill(P1.name);
  const row = page.getByRole("row", { name: new RegExp(P1.name) });
  await expect(row).toBeVisible();
  await expect(row.getByText("₱100.00/kg").first()).toBeVisible();

  await row.getByRole("button", { name: `Edit prices of ${P1.name}` }).click();
  const dialog = page.getByRole("dialog", { name: `Prices: ${P1.name}` });
  await dialog.getByLabel("Price at E2E Branch A").fill("123.45");
  await dialog.getByRole("button", { name: "Save prices" }).click();
  await expect(dialog).toBeHidden();
  await expect(row.getByText("₱123.45/kg")).toBeVisible();

  await page.getByRole("link", { name: "Changed prices" }).click();
  await expect(page.getByRole("heading", { name: "Retype these into the iBS POS." })).toBeVisible();
  const change = page.getByRole("row", { name: new RegExp(P1.name) });
  await expect(change).toBeVisible();
  await expect(change.getByText("₱100.00")).toBeVisible();
  await expect(change.getByText("₱123.45")).toBeVisible();
  await expect(change.getByText("E2E Branch A")).toBeVisible();
  await context.close();
});

test("admin raises a category by 10%: preview, then apply", async ({ browser }) => {
  test.setTimeout(120_000);
  const { username, password } = adminCredentials();
  const context = await newUiContext(browser);
  const page = await loginStaffUi(context, username, password);

  await page.goto("/internal/catalog/pricing?tab=bulk");
  await page.getByLabel("Products").selectOption({ label: CATEGORY });
  await page.getByLabel("Branch").selectOption({ label: "E2E Branch A" });
  await page.getByRole("button", { name: "Raise" }).click();
  await page.getByLabel("Amount", { exact: true }).fill("10");
  await page.getByRole("button", { name: "Preview" }).click();

  const preview = page.getByRole("region", { name: "Preview" });
  await expect(preview.getByText("2 prices will change.")).toBeVisible();
  // 123.45 + 10% = 135.795 → ₱135.80; 250.00 + 10% = ₱275.00
  await expect(preview.getByRole("row", { name: new RegExp(P1.name) }).getByText("₱135.80")).toBeVisible();
  await expect(preview.getByRole("row", { name: new RegExp(P2.name) }).getByText("₱275.00")).toBeVisible();

  await preview.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByText("2 prices changed")).toBeVisible();

  await page.getByRole("link", { name: "Prices", exact: true }).click();
  await page.getByLabel("Search products").fill(P2.name);
  const row = page.getByRole("row", { name: new RegExp(P2.name) });
  await expect(row.getByText("₱275.00/kg")).toBeVisible();
  await expect(row.getByText("₱250.00/kg")).toBeVisible(); // Branch B unchanged
  await context.close();
});
