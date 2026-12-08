# Phase 0 checklist: sign-in, roles and permissions

For Hannah and her supervisor. Do the steps in order. Each step says what you should see. Anything different is a failed step: write down the step number and what you saw.

## What changed

- **Customers** can create an account (`/signup`), sign in (`/signin`), sign out, and reset a forgotten password (`/forgot-password`, `/reset-password`).
- **Staff** sign in at `/login`. Staff pages (`/dashboard`, `/admin/...` and the other staff areas) need a staff account. A customer who opens them sees a "403 - Staff only" page. Someone not signed in is sent to `/login`.
- **Administration** screens for platform admins and staff who have the right permissions:
  - `/admin/users`: add internal users, change their role or branch, suspend, reactivate, deactivate.
  - `/admin/actions`: add and delete actions (what can be done, such as Create or Read).
  - `/admin/permissions`: tick a cell to create a permission (a module plus an action).
  - `/admin/roles` and `/admin/roles/[id]`: add and edit roles and choose their permissions.
- **The server checks every request.** The admin APIs (`/api/admin/users`, `roles`, `actions`, `permissions`) refuse customers and staff whose role lacks the permission. Staff tied to one branch cannot see or change another branch.
- **Seed data:** 19 modules, 4 actions, 76 permissions, 6 roles (Platform Admin, Super Admin, Branch Manager, Order Desk, Butcher / Packer, Rider) and 1 platform admin from the environment file.
- **Limits:** after 5 wrong passwords in 15 minutes the sign-in is blocked (429). Registration is limited to 5 per hour per IP address.
- **Google sign-in is switched off** (`GOOGLE_SIGNIN_ENABLED=false`).
- The list of actions the code actually checks is in `docs/ACTIONS-CHECKED.md`.

## How to test

There are two ways. Do the manual checklist below. Then run the automatic tests (Part B), which repeat the access checks quickly.

### Part A. Before you start

1. In `.env.local` make sure `BETTER_AUTH_URL=http://localhost:3100` (the test port). Leave `RESEND_API_KEY` empty, so reset links print in the server window instead of being emailed.
2. Start the app on the test port: `npm run dev:prod`. Leave that window open. **Expected:** it says it is ready on `http://localhost:3100`.
3. You need two test branches. Phase 0 has no branch screen, so run once: `npm run e2e:setup`. **Expected:** it prints `Branch ready: E2E Branch A (E2E-A)` and `Branch ready: E2E Branch B (E2E-B)`. Running it again is harmless. It writes only to the database named in `.env.local`, so check that is the dev database.

### Part B. Manual checklist (browser)

Use a private window for customer steps, so staff and customer sessions do not mix.

**Customer: register, sign out, sign in, reset password**

1. Open `http://localhost:3100/signup`. Fill in a first name, last name, a new email, a mobile number such as `09171234567`, and a password of at least 8 characters (twice). Press **Create account**. **Expected:** you land on the shop home page signed in.
2. Sign out from the account menu. **Expected:** the menu shows the signed-out state.
3. Open `/signin` and sign in with the same email and password. **Expected:** you land on the home page, signed in.
4. Try `/signup` again with the same email. **Expected:** "An account with this email already exists".
5. Sign out, open `/signin` and enter the wrong password. **Expected:** "Wrong email or password."
6. Open `/forgot-password`, enter your email and press **Send reset link**. **Expected:** "If that email has an account, we sent a reset link." Do the same with an email that has no account. **Expected:** exactly the same message.
7. Look at the server window (step A2). **Expected:** an email printout with a link containing `/reset-password?token=...`. Open that link in the browser.
8. Enter a new password twice and press **Change password**. **Expected:** "Your password has been changed. You can now sign in."
9. Sign in with the new password. **Expected:** works. The old password does not.
10. Open the same reset link again. **Expected:** "This link has expired or was already used. Request a new one."

**Customer is blocked from staff areas**

11. While signed in as the customer, open `http://localhost:3100/dashboard` and `/admin/users`. **Expected:** both show "403 - Staff only" and no staff data.
12. Open `/login` and sign in with the customer account. **Expected:** "This sign-in is for staff." and you are signed out.
13. While signed in as the customer, open `http://localhost:3100/api/admin/users` in the browser. **Expected:** a short error page or text (`FORBIDDEN`, status 403), not a list of users. Repeat for `/api/admin/roles`, `/api/admin/actions`, `/api/admin/permissions`.
14. Sign out, then open `/admin/users`. **Expected:** you are sent to `/login`. Open `/api/admin/users`. **Expected:** `UNAUTHENTICATED` (401).

**Platform admin: users, actions, roles, permissions**

15. Open `/login` and sign in with the platform admin email and password from `.env.local`. **Expected:** you land on the staff dashboard.
16. Open `/admin/actions`. **Expected:** the 4 system actions (create, read, update, delete) marked "system", with no delete button on them.
17. Add an action with key `approve` and name `Approve`. **Expected:** it appears in the list. Try key `Bad Key`. **Expected:** an error about lowercase letters, digits and underscores.
18. Open `/admin/permissions`. **Expected:** a grid of 19 modules by actions, with 76 ticked cells. Tick **Orders / Approve**. **Expected:** the cell stays ticked after the page refreshes.
19. Open `/admin/roles`. **Expected:** the 6 seeded roles marked "system". Press **Add role**. Name it `Test Counter`, scope **Own branch**, tick **Orders Read** and **Orders Approve**, press **Create role**. **Expected:** you return to the list and see the new role.
20. Open the `Test Counter` role. Untick **Orders Approve** and save. **Expected:** "Saved." and the permission count drops by 1.
21. Open the **Platform Admin** role. **Expected:** its name and scope are greyed out. Its permissions can still be edited (do not change them).
22. Open `/admin/users`. Press **Add user**. Fill: name `Desk A`, a new email, a temporary password, user type **Branch staff**, role **Order Desk**, branch **E2E Branch A**. Press **Add user**. **Expected:** the user appears in the list. (The password is not emailed.)
23. Add another: name `Manager A`, role **Branch Manager**, branch **E2E Branch A**. Add a third: name `Desk B`, role **Order Desk**, branch **E2E Branch B**.
24. Press **Suspend** on `Desk A`. **Expected:** status shows `suspended`. Press **Reactivate**. **Expected:** `active` again.

**Staff are blocked from actions their role lacks and from other branches**

25. Sign out. Sign in at `/login` as `Desk A` (Order Desk). Open `/admin/users`. **Expected:** "You do not have permission to view users." Open `/admin/roles`. **Expected:** "You do not have permission to view roles."
26. Still as `Desk A`, open `/api/admin/roles` in the browser. **Expected:** `FORBIDDEN` (403).
27. Sign out. Sign in as `Manager A` (Branch Manager). Open `/admin/users`. **Expected:** only branch A users are listed (`Desk A`, `Manager A`). `Desk B` is not shown. There is no **Add user** button, because the Branch Manager role can only read users.
28. As the platform admin, give `Manager A` the right to add users: in `/admin/roles` open **Branch Manager**, tick **Users Create**, save. Sign in as `Manager A` again and press **Add user**. **Expected:** the branch is fixed to branch A, and **Super admin** is not offered as a user type.
29. As `Manager A`, send a request to add a user to branch B. The screen does not allow it, so this is covered by the automatic test "branch A manager gets 403 creating a user in branch B" (Part C).
30. As the platform admin, set `Desk A` to **Suspended** while `Desk A` is signed in elsewhere. On the next page load or click in that session **Expected:** `Desk A` is signed out and sent to `/login`.
31. Undo step 28 (untick **Users Create** on Branch Manager) so the seeded role is back to normal.

**Rate limit**

32. At `/login` enter a real staff email with a wrong password 6 times in a row. **Expected:** the 6th try says "Too many attempts. Please wait a few minutes and try again." Wait 15 minutes before signing in again from the same computer.

### Part C. Automatic tests (Playwright)

The app from step A2 must be running. Set the platform admin sign-in for the test window, then run (PowerShell):

```
$env:E2E_ADMIN_EMAIL = "<platform admin email from .env.local>"
$env:E2E_ADMIN_PASSWORD = "<platform admin password from .env.local>"
npm run test:e2e
```

If this is the first time on this computer, also run `npx playwright install chromium` once.

Optional: `E2E_BASE_URL` (default `http://localhost:3100`).

The 10 tests are:

1. customer can register, sign out, sign in
2. customer is kept out of /dashboard and /admin/users
3. customer cannot use the staff sign-in
4. customer gets 401/403 from GET and POST /api/admin/users (and roles, actions, permissions)
5. Order Desk user gets 403 from POST /api/admin/roles
6. branch A manager gets 403 creating a user in branch B (and sees only branch A users)
7. suspended user is signed out on the next request (and works again once reactivated)
8. 6th wrong password within 15 minutes is rate-limited (429)
9. forgot password answers the same for known and unknown emails
10. admin creates an action, a permission, a role and a user in the screens

**Expected:** `10 passed`. Notes:

- The tests make their own data: emails look like `e2e-...@example.test`, roles and actions start with `E2E`. Users are deactivated at the end. Roles, actions and permissions the tests create stay in the dev database. Delete them from the admin screens if you like (a role can only be deleted when no user still has it, and deactivated users still count).
- Each test uses its own fake IP address, so the sign-in and register limits are not used up between tests or by your own browsing.
- No tests are skipped. Reading the reset link from the server window cannot be automated, so that is manual steps 6 to 10.

## Verification run by the agent (Task 10, Step 3)

| Check | Result |
|---|---|
| `npx tsc --noEmit` | no errors |
| `npx eslint` on the new e2e files, `playwright.config.ts` and `scripts/e2e-setup.ts` | no errors, no warnings |
| `npx vitest run` | 16 test files, 193 tests, all passed, no warnings |
| `npx playwright test --list` | 10 tests in 1 file parse |
| Playwright tests actually run | **not run by the agent** (they need your running server and database). Hannah runs them. |

Seed counts to confirm after the seed has been run: 19 modules, 4 actions, 76 permissions, 6 roles, 1 platform admin. You can see them in `/admin/permissions` (76 ticked cells) and `/admin/roles` (6 roles).

## Known limitations

- **Demo data is still in the browser** for orders, cart, addresses and the rest of the shop and staff screens. Only accounts, roles and permissions are real in Phase 0.
- **Every real customer currently sees the demo customer's addresses, orders and points.** ShopShell falls back to demo customer #0 until those features move to the database.
- **Staff `/login` ignores `?next=`.** After signing in, staff always land on `/dashboard`, even if they were sent to `/login` from another page.
- **The screens were only type-checked by the agent.** Nobody has clicked through them yet. This checklist is the first real run.
- **No branch admin screen.** The test branches are made by `npm run e2e:setup`.
- **No customer-account change screens** (profile edit and similar still use demo data).
- **Customer sign-out** is tested through the sign-out request in Playwright, and through the account menu in step 2 above.
- Tests leave `E2E ...` roles, actions and permissions in the dev database.

## After this checklist

Hannah runs Parts A to C. The supervisor reviews the results and approves Phase 0 before Phase 1 starts.
