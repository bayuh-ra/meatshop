# Actions checked per module

A new action added in the database only does something where the code checks for it. This file lists what the code checks today. Keep it in step with `docs/TECH-STACK.md` section 5.4.

## Actions the code checks per module (TECH-STACK 5.4)

| Module | create | read | update | delete |
|---|---|---|---|---|
| products (item master) | Add product | View | Edit shared details, images, categories | Archive product |
| branch_products | Add product to branches | View branch listings | Price, availability | Remove from branch |
| discounts | Create discount | View list and status | Edit, deactivate | Not used (deactivate instead) |
| special_discounts | Add program | View programs; view applications with **masked** ID | Edit program values; approve or reject applications; view **full** ID number and photo | Not used |
| categories | Create | View tree | Edit, move | Delete (only when empty) |
| inventory | Receive stock, add batch | View stock and batches | Adjust, count, write off expired | Not used (ledger is append-only) |
| orders | Staff-created order (only if walk-in is switched on) | View | Confirm, reject, weigh, prepare, assign rider, change status | Not used (orders are cancelled, never deleted) |
| refunds | Issue full or partial refund to wallet | View refunds | Not used | Not used |
| wallet | Not used | View wallets and ledgers | Manual adjustment with a required reason | Not used (ledger is append-only) |
| branches | Create branch | View | Edit | Close branch |
| users | Create internal user | View | Edit, suspend, reset password | Deactivate |
| roles | Create role, action, permission | View | Edit role permissions | Delete unused role, action or permission |
| settings | Not used | View | Edit | Not used |
| theme | Not used | View | Edit colors, logo | Not used |

Only the `users` and `roles` modules are checked by Phase 0 routes. Every other row is a plan for later phases.

## Phase 0 API routes and their exact checks

Every handler is wrapped in `withApi`, and the check is the first line of the handler.

### Users (Task 8)

| Route | Check |
|---|---|
| `GET /api/admin/users` | `requirePermission("users", "read")` |
| `POST /api/admin/users` | `requirePermission("users", "create")` |
| `PATCH /api/admin/users/[id]` | `requirePermission("users", "update")`; also `can(actor, "users", "delete")` decides whether a deactivated user's status may change |
| `DELETE /api/admin/users/[id]` | `requirePermission("users", "delete")` (deactivates; never deletes the row) |

### Roles, actions and permissions (Task 9)

All of these use the `roles` module.

| Route | Check |
|---|---|
| `GET /api/admin/roles` | `requirePermission("roles", "read")` |
| `POST /api/admin/roles` | `requirePermission("roles", "create")` |
| `PATCH /api/admin/roles/[id]` | `requirePermission("roles", "update")` |
| `DELETE /api/admin/roles/[id]` | `requirePermission("roles", "delete")` |
| `GET /api/admin/actions` | `requirePermission("roles", "read")` |
| `POST /api/admin/actions` | `requirePermission("roles", "create")` |
| `DELETE /api/admin/actions/[id]` | `requirePermission("roles", "delete")` |
| `GET /api/admin/permissions` | `requirePermission("roles", "read")` |
| `POST /api/admin/permissions` | `requirePermission("roles", "create")` |
| `DELETE /api/admin/permissions/[id]` | `requirePermission("roles", "delete")` |

### Rules enforced in the services, beyond the permission check

- Only a platform admin may grant or revoke any `theme:*` permission, on any role (403).
- An actor can create, edit or delete only roles whose scope is equal to or narrower than their own, and can grant only permissions they hold themselves.
- System roles cannot be renamed, re-scoped or deleted (409 `SYSTEM_ROLE`). Their permissions can be edited.
- A role assigned to users cannot be deleted or re-scoped (409 `ROLE_IN_USE`).
- System actions cannot be deleted (409 `SYSTEM_ACTION`). An action used by any permission cannot be deleted (409 `ACTION_IN_USE`).
- Duplicate role name, action key or module + action permission returns 409 `DUPLICATE`.
- Deleting a permission removes its role grants in the same transaction, and is refused (403) if any role wider than the actor holds it.
