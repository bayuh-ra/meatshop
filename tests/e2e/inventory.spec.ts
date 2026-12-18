import pg from 'pg';
import { expect, test } from '@playwright/test';
import { STAMP, adminCredentials, loginStaffUi, newUiContext } from './helpers';

// Inventory: an admin adds 2 kg (with an expiry date) to a fixture product, sees it on hand, then sees the movement.
// Run against the test-branch server (E2E_BASE_URL=http://localhost:3101 with scripts/with-test-db.mjs).
// The fixture product (tagged with this run's STAMP) is made in the test database and removed afterwards.

const RECEIPT = `E2E-DR-${STAMP}`;
const P = { sku: `E2EINV${STAMP}`, name: `E2E Stock Belly ${STAMP}` };
const SUPPLIER = `E2E Supplier ${STAMP}`;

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
    const ids = (await c.query('select id from products where sku = $1', [P.sku])).rows.map((r) => r.id);
    const bp = (await c.query('select id from branch_products where product_id = any($1)', [ids])).rows.map((r) => r.id);
    await c.query('delete from inventory_movements where branch_product_id = any($1)', [bp]);
    await c.query('update inventory_batches set receiving_line_id = null where branch_product_id = any($1)', [bp]);
    await c.query('delete from receiving_lines where branch_product_id = any($1)', [bp]);
    await c.query('delete from receivings where receipt_no like $1', [`${RECEIPT}%`]);
    await c.query('delete from inventory_batches where branch_product_id = any($1)', [bp]);
    await c.query('delete from branch_products where product_id = any($1)', [ids]);
    await c.query('delete from products where id = any($1)', [ids]);
    await c.query('delete from suppliers where name = $1', [SUPPLIER]);
  });
}

async function makeFixture() {
  await db(async (c) => {
    const branches = (await c.query('select id from branches where name = any($1)', [['E2E Branch A', 'E2E Branch B']])).rows.map(
      (r) => r.id,
    );
    expect(branches, 'E2E Branch A and B (run e2e:setup once)').toHaveLength(2);
    const id = (
      await c.query(
        `insert into products (id, sku, name, pos_name, unit, sold_by_weight, weight_choices_g, storage, special_discount_eligible, is_active, updated_at)
         values (gen_random_uuid(), $1, $2, $2, 'kg', true, '{}', 'fresh', false, true, now()) returning id`,
        [P.sku, P.name],
      )
    ).rows[0].id;
    // Every delivery needs a supplier.
    await c.query("insert into suppliers (id, name, status, updated_at) values (gen_random_uuid(), $1, 'active', now())", [SUPPLIER]);
    for (const b of branches) {
      await c.query(
        'insert into branch_products (id, product_id, branch_id, price_cents, is_available, reorder_point, updated_at) values (gen_random_uuid(), $1, $2, 30000, false, 0, now())',
        [id, b],
      );
    }
  });
}

/** A Manila calendar date `days` from today, 'YYYY-MM-DD'. */
const manilaDate = (days: number) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(Date.now() + days * 86_400_000),
  );

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  adminCredentials();
  await wipeFixture();
  await makeFixture();
});

test.afterAll(async () => {
  await wipeFixture();
});

test('admin adds 2 kg with an expiry date, sees it on hand and in Movements', async ({ browser }) => {
  test.setTimeout(120_000);
  const { username, password } = adminCredentials();
  const context = await newUiContext(browser);
  const page = await loginStaffUi(context, username, password);

  await page.goto('/internal/inventory');
  await expect(page.getByRole('heading', { name: 'Stock levels', exact: true })).toBeVisible();
  await page.getByLabel('Branch', { exact: true }).selectOption({ label: 'E2E Branch A' });
  await page.waitForURL(/branch=/);

  const stock = page.getByRole('region', { name: 'Stock levels' });
  await stock.getByLabel('Search products').fill(P.name);
  const row = stock.getByRole('listitem', { name: P.name });
  await expect(row).toBeVisible();
  await expect(row.getByText('0 kg')).toBeVisible();
  await expect(row.getByText('Out', { exact: true })).toBeVisible();

  await row.getByRole('button', { name: `Adjust ${P.name}` }).click();
  const dialog = page.getByRole('dialog', { name: `Adjust: ${P.name}` });
  await dialog.getByLabel('Quantity').fill('2');
  await dialog.getByLabel('Expiry date').fill(manilaDate(7));
  await dialog.getByLabel('Note').fill('E2E found in chiller');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();
  await expect(row.getByText('2 kg', { exact: true })).toBeVisible();
  await expect(row.getByText('In stock', { exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Movements' }).click();
  const ledger = page.getByRole('region', { name: 'Movements' });
  await ledger.getByLabel('Search products').fill(P.sku);
  const mv = ledger.getByRole('listitem', { name: new RegExp(P.name) });
  await expect(mv).toBeVisible();
  await expect(mv.getByText('+2 kg')).toBeVisible();
  await expect(mv.getByText('Adjustment')).toBeVisible();
  await expect(mv.getByText('E2E found in chiller')).toBeVisible();
  await context.close();
});

test('admin receives 1 line and on hand goes up; the receiving is listed', async ({ browser }) => {
  test.setTimeout(120_000);
  const { username, password } = adminCredentials();
  const context = await newUiContext(browser);
  const page = await loginStaffUi(context, username, password);

  await page.goto('/internal/inventory?tab=receiving');
  await page.getByLabel('Branch', { exact: true }).selectOption({ label: 'E2E Branch B' });
  await page.waitForURL(/branch=/);
  const receiving = page.getByRole('region', { name: 'Receiving' });
  await receiving.getByRole('link', { name: 'Receive delivery' }).click();
  const form = page.getByRole('form', { name: 'Receive stock' });
  await form.getByLabel('Supplier').selectOption({ label: SUPPLIER });
  await form.getByLabel('Receipt number').fill(RECEIPT);
  // Typing the item code and pressing Enter is what a scanner does.
  await form.getByRole('combobox', { name: 'Scan a barcode or search products' }).fill(P.sku);
  await page.keyboard.press('Enter');
  const line = form.getByRole('listitem', { name: P.name });
  await line.getByLabel('Quantity').fill('3');
  await line.getByLabel('Unit cost').fill('250');
  await line.getByLabel('Expiry date').fill(manilaDate(10));
  await form.getByRole('button', { name: 'Post to stock' }).click();
  await page.waitForURL(/tab=receiving/);
  await expect(receiving.getByRole('listitem', { name: new RegExp(RECEIPT) })).toBeVisible();
  // Under the approval limit: posted straight away. The value is in the markup twice (phone and desktop places).
  await expect(
    receiving
      .getByRole('listitem', { name: new RegExp(RECEIPT) })
      .getByText('₱750.00')
      .filter({ visible: true }),
  ).toBeVisible();
  await expect(receiving.getByRole('listitem', { name: new RegExp(RECEIPT) }).getByText('Posted')).toBeVisible();
  await receiving
    .getByRole('listitem', { name: new RegExp(RECEIPT) })
    .getByRole('button')
    .click();
  const panel = page.getByRole('dialog');
  await expect(panel.getByRole('listitem', { name: P.name }).getByText('3 kg')).toBeVisible();
  await expect(panel.getByText(/Fresh · \d+ days left/)).toBeVisible();
  await page.keyboard.press('Escape');

  await page.getByRole('link', { name: 'Stock levels' }).click();
  const stock = page.getByRole('region', { name: 'Stock levels' });
  await stock.getByLabel('Search products').fill(P.name);
  const row = stock.getByRole('listitem', { name: P.name });
  await expect(row.getByText('3 kg', { exact: true })).toBeVisible();
  await context.close();
});

test('a delivery over the approval limit waits, then Approve adds its stock', async ({ browser }) => {
  test.setTimeout(120_000);
  const BIG = `${RECEIPT}-BIG`;
  // Grams in stock of the fixture product at E2E Branch B.
  const onHandB = () =>
    db(async (c) =>
      Number(
        (
          await c.query(
            `select coalesce(sum(b.quantity), 0) as q from inventory_batches b join branch_products bp on bp.id = b.branch_product_id
             join products p on p.id = bp.product_id join branches br on br.id = bp.branch_id where p.sku = $1 and br.name = 'E2E Branch B'`,
            [P.sku],
          )
        ).rows[0].q,
      ),
    );
  const before = await onHandB();
  const { username, password } = adminCredentials();
  const context = await newUiContext(browser);
  const page = await loginStaffUi(context, username, password);

  await page.goto('/internal/inventory?tab=receiving');
  await page.getByLabel('Branch', { exact: true }).selectOption({ label: 'E2E Branch B' });
  await page.waitForURL(/branch=/);
  await page.getByRole('region', { name: 'Receiving' }).getByRole('link', { name: 'Receive delivery' }).click();
  const form = page.getByRole('form', { name: 'Receive stock' });
  await form.getByLabel('Supplier').selectOption({ label: SUPPLIER });
  await form.getByLabel('Receipt number').fill(BIG);
  await form.getByRole('combobox', { name: 'Scan a barcode or search products' }).fill(P.sku);
  await page.keyboard.press('Enter');
  const line = form.getByRole('listitem', { name: P.name });
  // 100 kg x ₱250 = ₱25,000: over the default ₱20,000 limit.
  await line.getByLabel('Quantity').fill('100');
  await line.getByLabel('Unit cost').fill('250');
  await line.getByLabel('Expiry date').fill(manilaDate(10));
  await form.getByRole('button', { name: 'Save for approval' }).click();
  await page.waitForURL(/tab=receiving/);
  expect(await onHandB()).toBe(before);

  const card = page.getByRole('region', { name: 'Awaiting approval' }).getByRole('listitem').filter({ hasText: BIG });
  await card.getByRole('button', { name: 'Approve & post to stock' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Approve & post to stock' }).click();
  await expect(card).toHaveCount(0);
  await expect(
    page
      .getByRole('region', { name: 'Delivery history' })
      .getByRole('listitem', { name: new RegExp(BIG) })
      .getByText('Posted'),
  ).toBeVisible();
  expect(await onHandB()).toBe(before + 100_000);
  await context.close();
});
