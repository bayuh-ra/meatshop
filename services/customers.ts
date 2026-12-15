// Customer accounts: view and suspend / reactivate. Only all-branch users (Admin, Super Admin) may use this.
import type { SessionUser } from '../lib/auth/session';
import { HttpError } from '../lib/http';
import { requireAllBranches } from '../lib/rbac/branch';
import type { CustomerRow, CustomerStatus } from '../types/customer';
import { changeCustomerStatus, findCustomerForUpdate, findCustomers } from '../prisma/helper/customer';
import { notFound } from './access/shared';

export async function listCustomers(): Promise<CustomerRow[]> {
  const rows = await findCustomers();
  return rows.map(({ user, wallet, addresses, _count, createdAt, ...c }) => ({
    ...c,
    username: user.username,
    email: user.email,
    emailVerified: user.emailVerified,
    status: user.status,
    suspendedByPlatform: user.suspendedByPlatform,
    createdAt: createdAt.toISOString(),
    walletBalanceCents: wallet?.balanceCents ?? 0,
    ordersCount: _count.orders,
    addresses: addresses.map((a) => ({
      id: a.id,
      label: a.label,
      line: [a.streetAddress, a.barangayName, a.cityName, a.provinceName, a.postalCode].filter(Boolean).join(', '),
      isDefault: a.isDefault,
    })),
  }));
}

export async function setCustomerStatus(actor: SessionUser, id: string, status: 'active' | 'suspended'): Promise<{ id: string }> {
  requireAllBranches(actor);
  const customer = await findCustomerForUpdate(id);
  if (!customer) throw notFound('Customer');

  const current: CustomerStatus = customer.user.status;
  if (customer.user.suspendedByPlatform) {
    throw new HttpError(409, 'CONFLICT', "Suspended by LAP IT. Only LAP IT can change this account's status.");
  }
  if (current === 'deactivated') throw new HttpError(409, 'CONFLICT', 'This account is deactivated and cannot be changed here.');
  if (current === status) throw new HttpError(409, 'CONFLICT', `This customer is already ${status}.`);

  const changed = await changeCustomerStatus(actor.id, customer, current, status);
  if (!changed) throw new HttpError(409, 'CONFLICT', 'The customer changed while you were editing. Reload and try again.');
  return { id };
}
