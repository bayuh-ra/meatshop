import pg from 'pg';
import { expect, test } from '@playwright/test';
import { STAMP, adminCredentials, loginStaffUi, newUiContext } from './helpers';

// Transfers: an admin sends 1 kg from branch A to branch B, then (as branch B) receives it; B's stock shows 1 kg.
// Run against the test-branch server (E2E_BASE_URL=http://localhost:3101 with scripts/with-test-db.mjs).
// Both branches, the product and its stock are made for this run only (tagged with STAMP) and removed afterwards.

const A = { code: `E2ETA${STAMP}`.toUpperCase(), name: `E2E Transfer A ${STAMP}` };
const B = { code: `E2ETB${STAMP}`.toUpperCase(), name: `E2E Transfer B ${STAMP}` };
const P = { sku: `E2ETRF${STAMP}`, name: `E2E Transfer Belly ${STAMP}` };

async function db<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set. Run the e2e tests with `pnpm test:e2e:testdb`.');
  if (url.includes('ep-misty-credit-biqqi1z6')) throw new Error('Refusing to change the production database.');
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
    const branches = (await c.query('select id from branches where code = any($1)', [[A.code, B.code]])).rows.map((r) => r.id);
    const products = (await c.query('select id from products where sku = $1', [P.sku])).rows.map((r) => r.id);
    const bp = (
      await c.query('select id from branch_products where product_id = any($1) or branch_id = any($2)', [products, branches])
    ).rows.map((r) => r.id);
    await c.query('delete from inventory_movements where branch_product_id = any($1)', [bp]);
    await c.query('delete from stock_transfers where from_branch_id = any($1) or to_branch_id = any($1)', [branches]); // lines cascade
    await c.query('delete from inventory_batches where branch_product_id = any($1)', [bp]);
    await c.query('delete from branch_products where id = any($1)', [bp]);
    await c.query('delete from products where id = any($1)', [products]);
    await c.query('delete from branches where id = any($1)', [branches]);
  });
}

/** A Manila calendar date `days` from today, 'YYYY-MM-DD'. */
const manilaDate = (days: number) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(Date.now() + days * 86_400_000),
  );

async function makeFixture() {
  await db(async (c) => {
    const branch = async (b: { code: string; name: string }) =>
      (
        await c.query(
          "insert into branches (id, code, name, phone, status, delivery_enabled, pickup_enabled, updated_at) values (gen_random_uuid(), $1, $2, '09170000000', 'paused', false, false, now()) returning id",
          [b.code, b.name],
        )
      ).rows[0].id as string;
    const branchA = await branch(A);
    const branchB = await branch(B);
    const productId = (
      await c.query(
        `insert into products (id, sku, name, pos_name, unit, sold_by_weight, weight_choices_g, storage, special_discount_eligible, is_active, updated_at)
         values (gen_random_uuid(), $1, $2, $2, 'kg', true, '{}', 'fresh', false, true, now()) returning id`,
        [P.sku, P.name],
      )
    ).rows[0].id;
    const bp = async (branchId: string) =>
      (
        await c.query(
          'insert into branch_products (id, product_id, branch_id, price_cents, is_available, reorder_point, updated_at) values (gen_random_uuid(), $1, $2, 30000, false, 0, now()) returning id',
          [productId, branchId],
        )
      ).rows[0].id as string;
    const bpA = await bp(branchA);
    await bp(branchB);
    await c.query(
      'insert into inventory_batches (id, branch_product_id, initial_quantity, quantity, expiry_date, received_at) values (gen_random_uuid(), $1, 2000, 2000, $2, now())',
      [bpA, manilaDate(7)],
    );
  });
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  adminCredentials();
  await wipeFixture();
  await makeFixture();
});

test.afterAll(async () => {
  await wipeFixture();
});

test("admin sends 1 kg from branch A, receives it at branch B, and B's stock shows 1 kg", async ({ browser }) => {
  test.setTimeout(120_000);
  const { username, password } = adminCredentials();
  const context = await newUiContext(browser);
  const page = await loginStaffUi(context, username, password);

  await page.goto('/internal/inventory?tab=transfers');
  await page.getByLabel('Branch', { exact: true }).selectOption({ label: `${A.name} (paused)` });
  await page.waitForURL(/branch=/);

  const transfers = page.getByRole('region', { name: 'Transfers' });
  await expect(transfers.getByText('No transfers in or out of this branch yet.')).toBeVisible();
  await transfers.getByRole('link', { name: 'Send stock' }).click();

  const form = page.getByRole('form', { name: 'Send stock' });
  await form.getByLabel('Send to').selectOption({ label: B.name });
  // Typing the item code and pressing Enter is what a scanner does.
  await form.getByRole('combobox', { name: 'Scan a barcode or search products' }).fill(P.sku);
  await page.keyboard.press('Enter');
  await form.getByLabel(`Quantity of ${P.name}`).fill('3');
  await expect(form.getByText('Only 2 kg left')).toBeVisible();
  await form.getByLabel(`Quantity of ${P.name}`).fill('1');
  await form.getByRole('button', { name: 'Send stock' }).click();
  await page.waitForURL(/tab=transfers/);

  const sent = transfers.getByRole('listitem', { name: /^TRF-/ });
  await expect(sent.getByText(P.name)).toBeVisible();
  await expect(sent.getByText('1 kg', { exact: true })).toBeVisible();
  await expect(sent.locator('[aria-current="step"]')).toContainText('Sent');
  await expect(transfers.getByRole('button', { name: /^Receive/ })).toHaveCount(0); // the sender can't receive

  // Branch B receives it.
  await page.getByLabel('Branch', { exact: true }).selectOption({ label: `${B.name} (paused)` });
  const waiting = page.getByRole('region', { name: 'Waiting for you' });
  await expect(waiting.getByText(`Arriving from ${A.name}`)).toBeVisible();
  await waiting.getByRole('button', { name: /^Receive TRF-/ }).click();
  const confirm = page.getByRole('dialog', { name: 'Did everything arrive?' });
  await confirm.getByRole('button', { name: 'Receive' }).click();
  await expect(confirm).toBeHidden();
  const all = page.getByRole('region', { name: 'All transfers' });
  await expect(all.locator('[aria-current="step"]')).toContainText('Received');

  await page.getByRole('link', { name: 'Stock levels' }).click();
  const stock = page.getByRole('region', { name: 'Stock levels' });
  await stock.getByLabel('Search products').fill(P.name);
  await expect(stock.getByRole('listitem', { name: P.name }).getByText('1 kg', { exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Movements' }).click();
  const ledger = page.getByRole('region', { name: 'Movements' });
  await ledger.getByLabel('Search products').fill(P.sku);
  await expect(ledger.getByRole('listitem', { name: new RegExp(P.name) }).filter({ hasText: 'Transfer in' })).toBeVisible();
  await context.close();
});
