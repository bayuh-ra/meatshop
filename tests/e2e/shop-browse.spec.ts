import { randomUUID } from "node:crypto";
import pg from "pg";
import { expect, test, type Page } from "@playwright/test";
import { BASE_URL, STAMP } from "./helpers";

// Customer browsing on a phone. Run with `pnpm test:e2e:testdb` against the test-branch server (port 3101).
// Creates two branches, one category and two products tagged with STAMP; removes them before and after.

const X = { id: randomUUID(), code: `EX${STAMP}`.slice(0, 12), name: `E2E X ${STAMP}` };
const Y = { id: randomUUID(), code: `EY${STAMP}`.slice(0, 12), name: `E2E Y ${STAMP}` };
const CAT = { id: randomUUID(), slug: `e2e-shop-${STAMP}`, name: `E2E Shop Cat ${STAMP} `.padEnd(60, "x") };
const BELLY = { id: randomUUID(), sku: `E2ESHOP${STAMP}A`, name: `Pork Belly ${STAMP}` };
const ONLY_Y = { id: randomUUID(), sku: `E2ESHOP${STAMP}B`, name: `Beef Shank ${STAMP}` };

async function db<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Run the e2e tests with `pnpm test:e2e:testdb`.");
  if (url.includes("ep-misty-credit-biqqi1z6")) throw new Error("Refusing to change the production database.");
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try { return await fn(c); } finally { await c.end(); }
}

async function wipe() {
  await db(async (c) => {
    const ids = [BELLY.id, ONLY_Y.id];
    await c.query("delete from branch_products where product_id = any($1)", [ids]);
    await c.query("delete from product_categories where product_id = any($1)", [ids]);
    await c.query("delete from products where id = any($1)", [ids]);
    await c.query("delete from categories where id = $1", [CAT.id]);
    await c.query("delete from branches where id = any($1)", [[X.id, Y.id]]);
  });
}

test.beforeAll(async () => {
  await wipe();
  await db(async (c) => {
    for (const b of [X, Y]) {
      await c.query(
        "insert into branches (id, code, name, phone, status, delivery_enabled, pickup_enabled, updated_at) values ($1,$2,$3,'09170000000','active',true,true,now())",
        [b.id, b.code, b.name],
      );
    }
    await c.query(
      "insert into categories (id, name, slug, sort_order, is_active, color, cold_chain_required, updated_at) values ($1,$2,$3,0,true,'#e10600',true,now())",
      [CAT.id, CAT.name, CAT.slug],
    );
    for (const [p, branch, cents] of [[BELLY, X, 34000], [ONLY_Y, Y, 52000]] as const) {
      await c.query(
        `insert into products (id, sku, name, pos_name, unit, sold_by_weight, weight_choices_g, storage, special_discount_eligible, is_active, last_imported_at, updated_at)
         values ($1,$2,$3,$3,'kg',true,'{}','fresh',false,true,now(),now())`,
        [p.id, p.sku, p.name],
      );
      await c.query("insert into product_categories (product_id, category_id) values ($1,$2)", [p.id, CAT.id]);
      await c.query(
        "insert into branch_products (id, product_id, branch_id, price_cents, is_available, reorder_point, updated_at) values ($1,$2,$3,$4,true,0,now())",
        [randomUUID(), p.id, branch.id, cents],
      );
    }
  });
});

test.afterAll(wipe);

test.use({ viewport: { width: 375, height: 812 } });

async function useBranch(page: Page, id: string) {
  await page.context().addCookies([{ name: "shop_branch", value: id, url: BASE_URL }]);
}

test("phone home, category, product, branch switch and search", async ({ page }) => {
  await useBranch(page, X.id);
  await page.goto(`${BASE_URL}/`);
  await expect(page.getByRole("heading", { name: "Fresh Meat Delivered to Your Home" })).toBeVisible();
  await expect(page.getByText(`Prices for ${X.name}`)).toBeVisible();
  for (const soon of ["Promos", "Reorder", "Track Order"]) {
    await expect(page.getByRole("link", { name: new RegExp(`${soon}.*Coming soon`) }).or(page.getByLabel(`${soon}, coming soon`))).toBeVisible();
  }
  const nav = page.getByRole("navigation", { name: "Shop" });
  for (const label of ["Home", "Categories", "Cart", "Orders", "Account"]) await expect(nav.getByRole("link", { name: label })).toBeVisible();

  const tile = page.getByRole("link", { name: CAT.name.trim() });
  await expect(tile).toBeVisible();
  const box = await tile.boundingBox();
  expect(box!.width).toBeLessThanOrEqual(375);
  await page.screenshot({ path: "test-results/shop-home-mobile.png", fullPage: true });

  await tile.click();
  await expect(page).toHaveURL(new RegExp(`/category/${CAT.slug}$`));
  const card = page.getByRole("link", { name: new RegExp(BELLY.name) });
  await expect(card).toContainText("₱340.00 / kg");
  await expect(page.getByText(ONLY_Y.name)).toHaveCount(0);

  await card.click();
  await expect(page.getByRole("heading", { name: BELLY.name })).toBeVisible();
  // Weighed goods with no pack sizes can't be ordered online.
  await expect(page.getByText("Not available to order online yet")).toBeVisible();
  await expect(page.getByRole("button", { name: /Add to cart/ })).toHaveCount(0);

  await page.getByRole("button", { name: `Prices for ${X.name}` }).click();
  await page.getByRole("button", { name: Y.name }).click();
  await expect(page.getByRole("heading", { name: `This item isn't available at ${Y.name}` })).toBeVisible();

  await page.goto(`${BASE_URL}/search?q=${encodeURIComponent(BELLY.name)}`);
  await expect(page.getByText("No products found")).toBeVisible();
  await useBranch(page, X.id);
  await page.goto(`${BASE_URL}/search?q=${encodeURIComponent(BELLY.name)}`);
  await expect(page.getByRole("link", { name: new RegExp(BELLY.name) })).toHaveCount(1);
});

test("a garbage branch cookie falls back to the default branch", async ({ page }) => {
  const first = await db(async (c) =>
    (await c.query("select name from branches where status = 'active' and (delivery_enabled or pickup_enabled) order by code limit 1")).rows[0].name as string);
  await useBranch(page, "garbage");
  const res = await page.goto(`${BASE_URL}/`);
  expect(res!.status()).toBe(200);
  await expect(page.getByText(`Prices for ${first}`)).toBeVisible();
});
