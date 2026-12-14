// TanStack Query keys, one place so a change can invalidate exactly what it affects.
export const queryKeys = {
  actions: ['access', 'actions'] as const,
  permissions: ['access', 'permissions'] as const,
  roles: ['access', 'roles'] as const,
  users: ['access', 'users'] as const,
  branches: ['admin', 'branches'] as const,
  suppliers: ['admin', 'suppliers'] as const,
  categories: ['admin', 'categories'] as const,
  cuts: ['admin', 'cuts'] as const,
  products: ['admin', 'products'] as const,
};
