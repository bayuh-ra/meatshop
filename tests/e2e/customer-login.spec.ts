import { expect, test } from '@playwright/test';
import { PASSWORD, loginApi, newApi, newUiContext, registerCustomerApi } from './helpers';

// A customer who logs in from the Account page must land on it, not back on the login page.
test('customer logs in to the account page and changes the password', async ({ browser }) => {
  test.setTimeout(180_000);
  const NEW_PASSWORD = 'E2e-Changed-Pass-2!';
  const api = await newApi();
  const customer = await registerCustomerApi(api);

  const context = await newUiContext(browser);
  const page = await context.newPage();
  const login = async (password: string) => {
    await page.goto('/account');
    await expect(page).toHaveURL(/\/login\?next=%2Faccount$/);
    const form = page.locator('main form');
    await form.getByLabel('Username').fill(customer.username);
    await form.locator('input[name="password"]').fill(password);
    await form.getByRole('button', { name: 'Login', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Personal details' })).toBeVisible({ timeout: 45_000 });
    await expect(page).toHaveURL(/\/account$/);
  };

  await login(PASSWORD);
  await expect(page.locator('main').getByText(customer.email)).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Personal details' })).toBeVisible();

  for (const path of ['addresses', 'payments', 'notifications']) {
    await page.goto(`/account/${path}`);
    await expect(page.getByText('Not available yet')).toBeVisible();
  }
  for (const path of ['/my-orders', '/checkout']) {
    await page.goto(path);
    await expect(
      page
        .locator('main')
        .getByText(path === '/checkout' ? 'Your cart is empty' : /no orders/i)
        .first(),
    ).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
  }

  await page.goto('/account/security');
  await page.getByRole('button', { name: 'Change password' }).click();
  await page.locator('input[name="currentPassword"]').fill('Wrong-Pass-1!');
  await page.locator('input[name="newPassword"]').fill(NEW_PASSWORD);
  await page.locator('input[name="confirmPassword"]').fill(NEW_PASSWORD);
  const save = page
    .locator('form')
    .filter({ has: page.locator('input[name="currentPassword"]') })
    .getByRole('button', { name: 'Change password' });
  await save.click();
  await expect(page.getByText('Current password is wrong')).toBeVisible();
  await page.locator('input[name="currentPassword"]').fill(PASSWORD);
  await save.click();
  await expect(page.getByText('Password changed', { exact: true })).toBeVisible();

  await page.locator('main').getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await login(NEW_PASSWORD);

  // "Sign out of all devices" also ends a session opened somewhere else.
  const otherDevice = await newApi();
  await loginApi(otherDevice, customer.username, NEW_PASSWORD);
  expect((await otherDevice.get('/api/account/me')).status()).toBe(200);
  await page.goto('/account/security');
  await page.getByRole('button', { name: 'Sign out of all devices' }).click();
  await expect(page).toHaveURL(/\/$/);
  expect((await otherDevice.get('/api/account/me')).status()).toBe(401);
  await otherDevice.dispose();
  await context.close();
  await api.dispose();
});
