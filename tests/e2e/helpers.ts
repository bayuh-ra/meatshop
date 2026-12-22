import pg from "pg";
import { expect, request as pwRequest, type APIRequestContext, type Browser, type BrowserContext } from "@playwright/test";

export const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3100";
export const PASSWORD = "E2e-Test-Pass-1!";

// Every email carries this run stamp, so a re-run never collides with an earlier run.
export const STAMP = Date.now().toString(36);
let counter = 0;
export const uniqueEmail = (label: string) => `e2e-${label}-${STAMP}-${++counter}@example.test`;
/** A valid username (4–20 chars, starts with a letter) that is new for every call, e.g. "e2e.signup.k3x9a7". */
export const uniqueUsername = (label: string) =>
  `e2e.${label.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 6)}.${STAMP.slice(-5)}${++counter}`;

// Login and register limits are per IP. A single valid IPv4 in X-Forwarded-For is what both
// Better Auth and our own rate limiter read, so each test context gets its own address and
// tests cannot use up each other's limits (or yours).
export function randomIp(): string {
  const n = () => 1 + Math.floor(Math.random() * 253);
  return `10.${n()}.${n()}.${n()}`;
}

/**
 * Accounts must confirm their email before they can log in. Tests cannot open the email, so this
 * marks it confirmed directly in the database. Runs only through `pnpm test:e2e:testdb`
 * (DATABASE_URL = the Neon test branch) and refuses the production endpoint.
 */
export async function markEmailVerified(email: string): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Run the e2e tests with `pnpm test:e2e:testdb`.");
  if (url.includes("ep-misty-credit-biqqi1z6")) throw new Error("Refusing to change the production database.");
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const r = await client.query("update users set email_verified = true where email = $1", [email.trim().toLowerCase()]);
    expect(r.rowCount, `verify ${email}`).toBe(1);
  } finally {
    await client.end();
  }
}

const headers = (ip: string) => ({ "x-forwarded-for": ip, origin: BASE_URL });

export function newApi(ip: string = randomIp()): Promise<APIRequestContext> {
  return pwRequest.newContext({ baseURL: BASE_URL, extraHTTPHeaders: headers(ip) });
}

/** A browser context whose requests come from their own fake IP. */
export function newUiContext(browser: Browser, ip: string = randomIp()): Promise<BrowserContext> {
  return browser.newContext({ baseURL: BASE_URL, extraHTTPHeaders: { "x-forwarded-for": ip } });
}

export async function loginApi(api: APIRequestContext, username: string, password: string) {
  const res = await api.post("/api/auth/sign-in/username", { data: { username, password } });
  expect(res.status(), `login as ${username}`).toBe(200);
}

/** The meat shop's admin (user type admin, role "Admin"), made by `pnpm e2e:setup`. Used for everything in /internal. */
export function adminCredentials(): { username: string; email: string; password: string } {
  const username = process.env.E2E_SHOP_ADMIN_USERNAME;
  const email = process.env.E2E_SHOP_ADMIN_EMAIL;
  const password = process.env.E2E_SHOP_ADMIN_PASSWORD;
  if (!username || !email || !password) {
    throw new Error("Set E2E_SHOP_ADMIN_USERNAME, _EMAIL and _PASSWORD and run `pnpm e2e:setup` before the e2e tests.");
  }
  return { username, email, password };
}

/** LAP IT's platform account (the seeded super admin). Only /platform accepts it. */
export function platformCredentials(): { username: string; password: string } {
  const username = process.env.E2E_ADMIN_USERNAME;
  const password = process.env.E2E_ADMIN_PASSWORD;
  if (!username || !password) {
    throw new Error("Set E2E_ADMIN_USERNAME and E2E_ADMIN_PASSWORD (the seeded super admin) before the e2e tests.");
  }
  return { username, password };
}

export async function signedInAdminApi(): Promise<APIRequestContext> {
  const { username, password } = adminCredentials();
  const api = await newApi();
  await loginApi(api, username, password);
  return api;
}

/** Registers a customer through the API and confirms their email, so they can log in. No session yet. */
export async function registerCustomerApi(api: APIRequestContext, label = "customer") {
  const email = uniqueEmail(label);
  const username = uniqueUsername(label);
  const res = await api.post("/api/register", {
    data: { email, username, password: PASSWORD, confirmPassword: PASSWORD, firstName: "E2E", lastName: "Customer", mobile: "09171234567", acceptedTerms: true },
  });
  expect(res.status(), "register").toBe(201);
  await markEmailVerified(email);
  return { email, username, password: PASSWORD };
}

export async function roleIdByName(admin: APIRequestContext, name: string): Promise<string> {
  const res = await admin.get("/api/admin/roles");
  expect(res.status()).toBe(200);
  const { roles } = (await res.json()) as { roles: { id: string; name: string }[] };
  const role = roles.find((r) => r.name === name);
  if (!role) throw new Error(`Role "${name}" not found. Has the seed been run?`);
  return role.id;
}

/** The id of the permission for a module key and an action key, e.g. ("users", "create"). */
export async function permissionId(admin: APIRequestContext, moduleKey: string, actionKey: string): Promise<string> {
  const res = await admin.get("/api/admin/permissions");
  expect(res.status()).toBe(200);
  const grid = (await res.json()) as {
    modules: { id: string; key: string }[];
    actions: { id: string; key: string }[];
    permissions: { id: string; moduleId: string; actionId: string }[];
  };
  const moduleId = grid.modules.find((m) => m.key === moduleKey)?.id;
  const actionId = grid.actions.find((a) => a.key === actionKey)?.id;
  const perm = grid.permissions.find((p) => p.moduleId === moduleId && p.actionId === actionId);
  if (!perm) throw new Error(`Permission ${moduleKey}:${actionKey} not found`);
  return perm.id;
}

export async function createRole(admin: APIRequestContext, name: string, scope: "own_branch" | "all_branches", permissionIds: string[]): Promise<string> {
  const res = await admin.post("/api/admin/roles", { data: { name, scope, permissionIds } });
  expect(res.status(), `create role ${name}`).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

export async function createStaff(
  actor: APIRequestContext,
  input: { roleId: string; branchId: string; label: string },
): Promise<{ id: string; email: string; username: string; password: string }> {
  const email = uniqueEmail(input.label);
  const username = uniqueUsername(input.label);
  const res = await actor.post("/api/admin/users", {
    data: { email, username, name: `E2E ${input.label}`, password: PASSWORD, userType: "branch_staff", roleId: input.roleId, branchId: input.branchId },
  });
  expect(res.status(), `create staff ${input.label}`).toBe(201);
  const { id } = (await res.json()) as { id: string };
  await markEmailVerified(email);
  return { id, email, username, password: PASSWORD };
}

/** Logs a customer into a browser context via the username sign-in API (shares the context cookie jar). */
export async function loginCustomerUi(context: BrowserContext, username: string, password: string) {
  const res = await context.request.post("/api/auth/sign-in/username", { data: { username, password } });
  expect(res.status(), `customer login ${username}`).toBe(200);
}

export async function loginStaffUi(context: BrowserContext, username: string, password: string) {
  const page = await context.newPage();
  await page.goto("/internal/login");
  await page.locator('input[name="username"]').fill(username);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Staff login" }).click();
  await page.waitForURL("**/internal/dashboard");
  return page;
}

/**
 * Phase 0 has no branch API, so the ids of the two test branches are read from the
 * "Add user" form (the option values are the branch ids). Needs `npm run e2e:setup` first.
 */
export async function findTestBranchIds(browser: Browser): Promise<{ a: string; b: string }> {
  const { username, password } = adminCredentials();
  const context = await newUiContext(browser);
  try {
    const page = await loginStaffUi(context, username, password);
    await page.goto("/internal/admin/users");
    await page.getByRole("button", { name: "Add user" }).click();
    const options = await page.locator('select[name="branchId"] option').evaluateAll((els) =>
      els.map((o) => ({ id: (o as HTMLOptionElement).value, name: o.textContent ?? "" })),
    );
    const a = options.find((o) => o.name.trim() === "E2E Branch A")?.id;
    const b = options.find((o) => o.name.trim() === "E2E Branch B")?.id;
    if (!a || !b) throw new Error('Branches "E2E Branch A" and "E2E Branch B" not found. Run `npm run e2e:setup` once first.');
    return { a, b };
  } finally {
    await context.close();
  }
}
