import { expect, test, type APIRequestContext } from "@playwright/test";
import {
  BASE_URL, PASSWORD, STAMP, adminCredentials, createRole, createStaff, findTestBranchIds, newApi, newUiContext,
  markEmailVerified, permissionId, randomIp, registerCustomerApi, roleIdByName, loginApi, loginStaffUi, signedInAdminApi, uniqueEmail, uniqueUsername,
} from "./helpers";

// Run with `pnpm test:e2e:testdb` against `pnpm dev:testdb` (port 3101, Neon "test" branch), never production.
// Needs the E2E_* values in .env.test.local and the shop admin + two test branches from `pnpm e2e:setup`.

let admin: APIRequestContext;
let branchA: string;
let branchB: string;
let orderDeskRoleId: string;
let managerRoleId: string; // custom own-branch role: users read + create
const createdUserIds: string[] = [];

test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  adminCredentials();
  admin = await signedInAdminApi();
  ({ a: branchA, b: branchB } = await findTestBranchIds(browser));
  orderDeskRoleId = await roleIdByName(admin, "Order Desk");
  const usersRead = await permissionId(admin, "users", "read");
  const usersCreate = await permissionId(admin, "users", "create");
  managerRoleId = await createRole(admin, `E2E Branch Users ${STAMP}`, "own_branch", [usersRead, usersCreate]);
});

test.afterAll(async () => {
  // Users cannot be deleted, only deactivated. Roles, actions and permissions made by the tests stay (marked E2E).
  for (const id of createdUserIds) await admin.delete(`/api/admin/users/${id}`);
  await admin.dispose();
});

async function staff(label: string, roleId: string, branchId: string) {
  const s = await createStaff(admin, { roleId, branchId, label });
  createdUserIds.push(s.id);
  return s;
}

test("customer signs up, must confirm their email, then logs in and out", async ({ browser }) => {
  const context = await newUiContext(browser);
  const page = await context.newPage();
  const email = uniqueEmail("signup");
  const username = uniqueUsername("signup");

  await page.goto("/sign-up");
  await page.locator('input[name="firstName"]').fill("E2E");
  await page.locator('input[name="lastName"]').fill("Signup");
  await page.locator('input[name="username"]').fill(username);
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="mobile"]').fill("09171234567");
  await page.locator('input[name="password"]').fill(PASSWORD);
  await page.locator('input[name="confirmPassword"]').fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();

  // No session yet: the page asks them to confirm their email.
  await expect(page.getByText("Check your email")).toBeVisible();
  const session = async () => (await (await page.request.get("/api/auth/get-session")).json()) as { user?: { email: string } } | null;
  expect(await session()).toBeNull();

  const login = async () => {
    await page.goto("/login");
    await page.locator('input[name="username"]').fill(username);
    await page.locator('input[name="password"]').fill(PASSWORD);
    await page.getByRole("button", { name: "Login", exact: true }).click();
  };

  // Logging in before confirming is refused.
  await login();
  await expect(page.getByText("Please confirm your email first.", { exact: false })).toBeVisible();
  expect(await session()).toBeNull();

  // After confirming (the link in the email), login works.
  await markEmailVerified(email);
  await login();
  await page.waitForURL((u) => u.pathname === "/");
  expect((await session())?.user?.email).toBe(email);

  const out = await page.request.post("/api/auth/sign-out", { headers: { origin: BASE_URL }, data: {} });
  expect(out.ok()).toBe(true);
  expect(await session()).toBeNull();
  await context.close();
});

test("customer is kept out of /internal/dashboard and /internal/admin/users", async ({ browser }) => {
  const context = await newUiContext(browser);
  const customer = await registerCustomerApi(context.request);
  await loginApi(context.request, customer.username, customer.password);
  const page = await context.newPage();

  for (const path of ["/internal/dashboard", "/internal/admin/users"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/unauthorized$/);
    await expect(page.getByRole("heading", { name: "403 – No access" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Add user" })).toHaveCount(0);
  }
  await context.close();

  // Signed out: sent to the staff login page.
  const anon = await newUiContext(browser);
  const anonPage = await anon.newPage();
  await anonPage.goto("/internal/admin/users");
  await expect(anonPage).toHaveURL(/\/internal\/login\?next=/);
  await anon.close();
});

test("customer cannot use the staff login", async ({ browser }) => {
  const api = await newApi();
  const { username, password } = await registerCustomerApi(api);
  await api.dispose();

  const context = await newUiContext(browser);
  const page = await context.newPage();
  await page.goto("/internal/login");
  await page.locator('input[name="username"]').fill(username);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Staff login" }).click();
  await expect(page.getByText("This login is for staff.")).toBeVisible();
  await context.close();
});

test("customer gets 401/403 from GET and POST /api/admin/users (and the other admin APIs)", async () => {
  const anon = await newApi();
  expect((await anon.get("/api/admin/users")).status()).toBe(401);
  expect((await anon.post("/api/admin/users", { data: {} })).status()).toBe(401);
  await anon.dispose();

  const api = await newApi();
  const customer = await registerCustomerApi(api);
  await loginApi(api, customer.username, customer.password);
  expect((await api.get("/api/admin/users")).status()).toBeGreaterThanOrEqual(401);
  expect((await api.post("/api/admin/users", { data: {} })).status()).toBeGreaterThanOrEqual(401);
  for (const path of ["users", "roles", "actions", "permissions"]) {
    expect((await api.get(`/api/admin/${path}`)).status(), `GET ${path}`).toBe(403);
    expect((await api.post(`/api/admin/${path}`, { data: {} })).status(), `POST ${path}`).toBe(403);
  }
  await api.dispose();
});

test("Order Desk user gets 403 from POST /api/admin/roles", async ({ browser }) => {
  const desk = await staff("orderdesk", orderDeskRoleId, branchA);
  const api = await newApi();
  await loginApi(api, desk.username, desk.password);

  expect((await api.post("/api/admin/roles", { data: { name: "Nope", scope: "own_branch", permissionIds: [] } })).status()).toBe(403);
  expect((await api.get("/api/admin/roles")).status()).toBe(403);
  expect((await api.get("/api/admin/users")).status()).toBe(403);
  expect((await api.post("/api/admin/users", { data: {} })).status()).toBe(403);
  await api.dispose();

  const context = await newUiContext(browser);
  const page = await loginStaffUi(context, desk.username, desk.password);
  await page.goto("/internal/admin/users");
  await expect(page).toHaveURL(/\/unauthorized$/);
  await expect(page.getByRole("heading", { name: "403 – No access" })).toBeVisible();
  await context.close();
});

test("branch A manager gets 403 creating a user in branch B", async () => {
  const manager = await staff("managerA", managerRoleId, branchA);
  const staffB = await staff("staffB", orderDeskRoleId, branchB);
  const api = await newApi();
  await loginApi(api, manager.username, manager.password);

  // The manager may only hand out roles whose permissions they hold themselves, so they assign their own role.
  const body = (label: string, branchId: string, userType = "branch_staff") => ({
    email: uniqueEmail(label), username: uniqueUsername(label), name: `E2E ${label}`, password: PASSWORD, userType, roleId: managerRoleId, branchId,
  });

  // A role with permissions the manager lacks (Order Desk) is refused even in their own branch.
  expect((await api.post("/api/admin/users", { data: { ...body("escalate", branchA), roleId: orderDeskRoleId } })).status()).toBe(403);

  expect((await api.post("/api/admin/users", { data: body("inB", branchB) })).status()).toBe(403);
  expect((await api.post("/api/admin/users", { data: body("superByManager", branchA, "admin") })).status()).toBe(403);

  const own = await api.post("/api/admin/users", { data: body("inA", branchA) });
  expect(own.status()).toBe(201);
  createdUserIds.push(((await own.json()) as { id: string }).id);

  // Only branch A staff are listed, and branch B staff cannot be edited.
  const list = (await (await api.get("/api/admin/users")).json()) as { users: { email: string; branchId: string | null }[] };
  expect(list.users.length).toBeGreaterThan(0);
  expect(list.users.every((u) => u.branchId === branchA)).toBe(true);
  expect(list.users.some((u) => u.email === staffB.email)).toBe(false);
  expect((await api.patch(`/api/admin/users/${staffB.id}`, { data: { name: "Hacked" } })).status()).toBe(403);
  await api.dispose();
});

test("suspended user is logged out on the next request", async () => {
  const user = await staff("suspendme", managerRoleId, branchA);
  const api = await newApi();
  await loginApi(api, user.username, user.password);
  expect((await api.get("/api/admin/users")).status()).toBe(200);

  expect((await admin.patch(`/api/admin/users/${user.id}`, { data: { status: "suspended" } })).status()).toBe(200);
  expect((await api.get("/api/admin/users")).status()).toBe(401);

  // Logging in again does not help while suspended.
  await api.post("/api/auth/sign-in/username", { data: { username: user.username, password: user.password } });
  expect((await api.get("/api/admin/users")).status()).toBe(401);

  expect((await admin.patch(`/api/admin/users/${user.id}`, { data: { status: "active" } })).status()).toBe(200);
  await loginApi(api, user.username, user.password);
  expect((await api.get("/api/admin/users")).status()).toBe(200);
  await api.dispose();
});

test("6th wrong password within 15 minutes is rate-limited (429)", async () => {
  const setup = await newApi();
  const { username } = await registerCustomerApi(setup);
  await setup.dispose();

  const api = await newApi(randomIp()); // a fresh IP, so only this test is limited
  for (let i = 1; i <= 5; i++) {
    const res = await api.post("/api/auth/sign-in/username", { data: { username, password: "wrong-password-1" } });
    expect([400, 401], `attempt ${i}`).toContain(res.status());
  }
  expect((await api.post("/api/auth/sign-in/username", { data: { username, password: "wrong-password-1" } })).status()).toBe(429);
  await api.dispose();
});

test("forgot password answers the same for known and unknown emails", async () => {
  const api = await newApi();
  const { email } = await registerCustomerApi(api);
  const ask = (e: string) => api.post("/api/auth/request-password-reset", { data: { email: e, redirectTo: "/reset-password" } });
  const known = await ask(email);
  const unknown = await ask(uniqueEmail("nobody"));
  expect(known.status()).toBe(200);
  expect(unknown.status()).toBe(known.status());
  expect(await unknown.json()).toEqual(await known.json());
  await api.dispose();
});

test("admin creates an action, a permission, a role and a user in the screens", async ({ browser }) => {
  const { username, password } = adminCredentials();
  const context = await newUiContext(browser);
  const page = await loginStaffUi(context, username, password);
  const key = `e2e_${STAMP}`;
  const actionName = `E2E ${STAMP}`;
  const roleName = `E2E Role ${STAMP}`;
  const userEmail = uniqueEmail("screen");
  const userName = uniqueUsername("screen");

  // 1. Action
  await page.goto("/internal/admin/actions");
  await page.locator('input[name="key"]').fill(key);
  await page.locator('input[name="name"]').fill(actionName);
  await page.getByRole("button", { name: "Add action" }).click();
  // Earlier runs leave E2E actions behind, so the new one may be on a later page: search for it.
  await page.getByPlaceholder("Search actions").fill(key);
  await expect(page.getByText(key, { exact: true })).toBeVisible();

  // 2. Permission: Orders + the new action
  await page.goto("/internal/admin/permissions");
  const cell = page.getByRole("checkbox", { name: `Orders ${actionName}`, exact: true });
  // The box ticks once the server has saved the permission, so click and wait instead of check().
  await cell.click();
  await expect(cell).toBeChecked();

  // 3. Role with that permission
  await page.goto("/internal/admin/roles/new");
  await page.locator('input[name="name"]').fill(roleName);
  await page.locator('select[name="scope"]').selectOption("own_branch");
  // The shop's Admin role holds every non-theme permission, so the one made in step 2 can be granted at once.
  const newPermission = page.getByRole("checkbox", { name: `Orders ${actionName}`, exact: true });
  await expect(newPermission).toBeEnabled();
  await newPermission.check();
  await page.getByRole("checkbox", { name: "Orders Read", exact: true }).check();
  await page.getByRole("button", { name: "Create role" }).click();
  await page.waitForURL((u) => u.pathname === "/internal/admin/roles");
  await expect(page.getByText(roleName)).toBeVisible();

  // 4. User with that role in branch A
  await page.goto("/internal/admin/users");
  await page.getByRole("button", { name: "Add user" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator('input[name="name"]').fill("E2E Screen User");
  await dialog.locator('input[name="username"]').fill(userName);
  await dialog.locator('input[name="email"]').fill(userEmail);
  await dialog.locator('input[name="password"]').fill(PASSWORD);
  await dialog.locator('select[name="roleId"]').selectOption({ label: roleName });
  await dialog.locator('select[name="branchId"]').selectOption({ label: "E2E Branch A" });
  await dialog.getByRole("button", { name: "Add user" }).click();
  await expect(page.getByText(userEmail)).toBeVisible();
  await context.close();

  // After confirming their email, the new user can log in but holds none of the user or role permissions.
  await markEmailVerified(userEmail);
  const api = await newApi();
  await loginApi(api, userName, PASSWORD);
  expect((await api.get("/api/admin/users")).status()).toBe(403);
  expect((await api.get("/api/admin/roles")).status()).toBe(403);
  await api.dispose();

  const list = (await (await admin.get("/api/admin/users")).json()) as { users: { id: string; email: string }[] };
  const created = list.users.find((u) => u.email === userEmail);
  if (created) createdUserIds.push(created.id);
});
